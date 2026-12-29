"""Record the fixtures of the unit tests (tests/fixtures/) from a real Windows host.

Everything is produced by pywinrm 0.5.0, the reference client, talking to the
host with NTLM and encrypted messages:

- {create,command,send,receive,delete}-{request,response}.xml: the cleartext
  SOAP messages of the operations this package does, for bootstrap.ps1 (the
  command line) running script.ps1 (its standard input)
- receive-running-response.xml: a Receive while the command is running
- receive-timeout-response.xml, receive-deleted-shell-response.xml: faults
- create-access-denied-response.xml: fault answered to an account which is not
  an administrator (only with WINRM_TEST_STANDARD_USERNAME / _PASSWORD)
- pywinrm-receive-response.xml: output of a script run the way pywinrm does
  (`run_ps`): progress records on stderr, streams in several pieces
- sealed-delete.json: the HTTP bodies of the Delete, as sealed by the NTLM
  session, with their signature and ciphertext cut out as pywinrm does

No fixture contains a secret: the NTLM messages (HTTP headers) are not
recorded and the session key is not kept.

    WINRM_TEST_HOST=… WINRM_TEST_USERNAME=… WINRM_TEST_PASSWORD=… \\
        python3 -I tests/capture-fixtures.py <directory containing the winrm package>
"""

import base64
import json
import os
import struct
import sys
import time

sys.path.insert(0, sys.argv[1])

import requests  # noqa: E402
from winrm import Session  # noqa: E402
from winrm.exceptions import WinRMOperationTimeoutError, WinRMTransportError, WSManFaultError  # noqa: E402
from winrm.protocol import Protocol  # noqa: E402
from winrm.transport import Transport  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")
ENDPOINT = "http://%s:5985/wsman" % os.environ["WINRM_TEST_HOST"]
BOUNDARY = b"--Encrypted Boundary"

recording = {"name": None, "http": None}


def write(name, content):
    with open(os.path.join(FIXTURES, name), "wb") as file:
        file.write(content if isinstance(content, bytes) else content.encode())


def read(name):
    with open(os.path.join(FIXTURES, name), newline="") as file:
        return file.read()


http_send = requests.Session.send


def record_http(self, prepared, **kwargs):
    response = http_send(self, prepared, **kwargs)
    recording["http"] = (prepared.headers.get("Content-Type"), prepared.body or b"", response)
    return response


requests.Session.send = record_http

soap_send = Transport.send_message


def record_soap(self, message):
    name = recording["name"]
    response = None
    try:
        response = soap_send(self, message)
    except WinRMTransportError as error:
        # a fault
        response = error.response_text
        raise
    finally:
        if name is not None and response is not None:
            write(name + "-request.xml", message)
            write(name + "-response.xml", response)
    return response


Transport.send_message = record_soap


def record(name, operation, *args, **kwargs):
    recording["name"] = name
    try:
        return operation(*args, **kwargs)
    except (WinRMOperationTimeoutError, WSManFaultError) as error:
        print("%s: %s" % (name, type(error).__name__))
    finally:
        recording["name"] = None


def connect(username, password):
    return Protocol(ENDPOINT, transport="ntlm", username=username, password=password, message_encryption="always")


def bootstrap_arguments():
    encoded = base64.b64encode(read("bootstrap.ps1").encode("utf_16_le")).decode()
    return ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded]


def cut(body):
    """signature and ciphertext of a sealed body, the way pywinrm reads them (winrm/encryption.py)"""
    payload = [part for part in body.split(BOUNDARY + b"\r\n") if part][1]
    if payload.endswith(BOUNDARY + b"--\r\n"):
        payload = payload[: len(payload) - 24]
    data = payload.replace(b"\tContent-Type: application/octet-stream\r\n", b"")
    signature_length = struct.unpack("<i", data[:4])[0]
    return data[4 : 4 + signature_length], data[4 + signature_length :]


def sealed(content_type, body, plaintext):
    signature, ciphertext = cut(body)
    return {
        "contentType": content_type,
        "body": base64.b64encode(body).decode(),
        "plaintext": plaintext,
        "signature": signature.hex(),
        "ciphertext": base64.b64encode(ciphertext).decode(),
    }


protocol = connect(os.environ["WINRM_TEST_USERNAME"], os.environ["WINRM_TEST_PASSWORD"])

# the flow of this package
shell = record("create", protocol.open_shell, codepage=65001, idle_timeout="PT120S")
command = record(
    "command",
    protocol.run_command,
    shell,
    "powershell.exe",
    bootstrap_arguments(),
    console_mode_stdin=False,
    skip_cmd_shell=True,
)
record("send", protocol.send_command_input, shell, command, read("script.ps1").encode(), end=True)
time.sleep(3)  # the whole output in one Receive
print("script.ps1:", record("receive", protocol.get_command_output_raw, shell, command))

# a command which is still running, then one which writes nothing during the operation timeout
running = protocol.run_command(
    shell, "powershell.exe", bootstrap_arguments(), console_mode_stdin=False, skip_cmd_shell=True
)
protocol.send_command_input(shell, running, b'"started"\nStart-Sleep -Seconds 40\n', end=True)
time.sleep(3)
print("running:", record("receive-running", protocol.get_command_output_raw, shell, running))
record("receive-timeout", protocol.get_command_output_raw, shell, running)
os.remove(os.path.join(FIXTURES, "receive-running-request.xml"))
os.remove(os.path.join(FIXTURES, "receive-timeout-request.xml"))

record("delete", protocol.close_shell, shell, close_session=False)
content_type, body, response = recording["http"]
with open(os.path.join(FIXTURES, "sealed-delete.json"), "w") as file:
    json.dump(
        {
            "request": sealed(content_type, body, read("delete-request.xml")),
            "response": sealed(response.headers["Content-Type"], response.content, read("delete-response.xml")),
        },
        file,
        indent=2,
    )
    file.write("\n")

record("receive-deleted-shell", protocol.get_command_output_raw, shell, command)
os.remove(os.path.join(FIXTURES, "receive-deleted-shell-request.xml"))

# the way of pywinrm: the script in the command line, a console in code page 437, no $ProgressPreference
session = Session(
    ENDPOINT,
    auth=(os.environ["WINRM_TEST_USERNAME"], os.environ["WINRM_TEST_PASSWORD"]),
    transport="ntlm",
    message_encryption="always",
)
receive = session.protocol.get_command_output_raw


def record_receive(shell, command):
    time.sleep(3)
    return record("pywinrm-receive", receive, shell, command)


session.protocol.get_command_output_raw = record_receive
result = session.run_ps(
    'Write-Output "hello"\n[Console]::Error.WriteLine("this goes to stderr")\n'
    + '@{ answer = 42 } | ConvertTo-Json -Compress\nexit 3\n'
)
print("pywinrm:", result.status_code, result.std_out)
os.remove(os.path.join(FIXTURES, "pywinrm-receive-request.xml"))

if "WINRM_TEST_STANDARD_USERNAME" in os.environ:
    standard = connect(os.environ["WINRM_TEST_STANDARD_USERNAME"], os.environ["WINRM_TEST_STANDARD_PASSWORD"])
    record("create-access-denied", standard.open_shell, codepage=65001)
    os.remove(os.path.join(FIXTURES, "create-access-denied-request.xml"))
