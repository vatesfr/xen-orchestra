"""Runs a PowerShell script with pywinrm (NTLM, encrypted messages), the reference client, and prints its result as JSON.

usage: WINRM_TEST_HOST=… WINRM_TEST_USERNAME=… WINRM_TEST_PASSWORD=… \
       python3 -I oracle-run-ps.py <directory containing the winrm package> < script.ps1
"""
import base64
import json
import os
import sys

sys.path.insert(0, sys.argv[1])

import winrm  # noqa: E402

session = winrm.Session(
    "http://%s:5985/wsman" % os.environ["WINRM_TEST_HOST"],
    auth=(os.environ["WINRM_TEST_USERNAME"], os.environ["WINRM_TEST_PASSWORD"]),
    transport="ntlm",
    message_encryption="always",
)
result = session.run_ps(sys.stdin.read())
json.dump({"exitCode": result.status_code, "stdout": base64.b64encode(result.std_out).decode()}, sys.stdout)
