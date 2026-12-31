"""pyspnego as an NTLM acceptor (server side), driven by src/NtlmClient.integ.mts.

    NTLM_USER_FILE=<file> python3 -I tests/oracle-acceptor.py <directory containing the spnego package>

The accounts it accepts are the `DOMAIN:user:password` lines of NTLM_USER_FILE.

It reads one request per line on stdin, `<command> <base64 payload>`, and
answers one line on stdout, `ok <base64 result>` or `error <base64 message>`:

    step <NTLM token>               the CHALLENGE token, or nothing once the context is complete
    unwrap <signature ciphertext>   the plaintext of a message sealed by the client
    wrap <plaintext>                the signature and the ciphertext, concatenated
"""

import base64
import sys

sys.path.insert(0, sys.argv[1])

import spnego  # noqa: E402

server = spnego.server(protocol="ntlm", options=spnego.NegotiateOptions.use_ntlm)


def step(token):
    challenge = server.step(token)
    if challenge is None and not server.complete:
        raise RuntimeError("no token and the context is not complete")
    return challenge or b""


COMMANDS = {
    "step": step,
    "unwrap": lambda sealed: server.unwrap(sealed).data,
    "wrap": lambda plaintext: server.wrap(plaintext, encrypt=True).data,
}

for line in sys.stdin:
    command, _, payload = line.strip().partition(" ")
    try:
        status, result = "ok", COMMANDS[command](base64.b64decode(payload))
    except Exception as error:
        status, result = "error", str(error).encode()
    print(status, base64.b64encode(result).decode(), flush=True)
