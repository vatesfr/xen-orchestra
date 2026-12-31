"""Print the known-answer vectors hard-coded in src/*.test.mts.

Every value comes from pyspnego (the reference NTLM implementation), made
deterministic by replacing its random source, clock, host name and version.

    python3 -I tests/generate-vectors.py <directory containing the spnego package>
"""

import json
import os
import sys
import tempfile

sys.path.insert(0, sys.argv[1])

import spnego  # noqa: E402
import spnego._ntlm as ntlm  # noqa: E402
from spnego._ntlm_raw import crypto, messages  # noqa: E402
from spnego._ntlm_raw.md4 import md4  # noqa: E402
from spnego._ntlm_raw.security import seal  # noqa: E402

TIMESTAMP = bytes.fromhex("0090d336b734c301")


def primitives():
    md4_inputs = [
        # RFC 1320 A.5 test suite
        "",
        "a",
        "abc",
        "message digest",
        "abcdefghijklmnopqrstuvwxyz",
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
        "1234567890" * 8,
        # padding boundaries: the length field fits in the last block up to 55 bytes
        "a" * 55,
        "a" * 56,
        "a" * 64,
    ]

    def rc4_keystream(key):
        # RFC 6229 lists the key stream at offsets 0, 16, 240 and 256
        stream = crypto.rc4k(bytes.fromhex(key), b"\x00" * 272)
        return {str(offset): stream[offset : offset + 16].hex() for offset in [0, 16, 240, 256]}

    return {
        "md4": {text: md4(text.encode()).hex() for text in md4_inputs},
        "rc4_keystream": {key: rc4_keystream(key) for key in ["0102030405", "0102030405060708090a0b0c0d0e0f10"]},
    }


def ms_nlmp_4_2_4():
    """Same inputs as the NTLMv2 examples of MS-NLMP 4.2.4."""
    server_challenge = bytes.fromhex("0123456789abcdef")
    client_challenge = b"\xaa" * 8
    session_key = b"\x55" * 16
    flags = 0xE28A8233
    plaintext = "Plaintext".encode("utf-16-le")

    target_info = messages.TargetInfo()
    target_info[messages.AvId.nb_domain_name] = "Domain"
    target_info[messages.AvId.nb_computer_name] = "Server"

    nt_hash = crypto.ntowfv1("Password")
    ntowfv2 = crypto.ntowfv2("User", nt_hash, "Domain")
    nt_response, _, key_exchange_key = crypto.compute_response_v2(
        ntowfv2, server_challenge, client_challenge, messages.FileTime.unpack(b"\x00" * 8), target_info
    )

    result = {
        "target_info": target_info.pack().hex(),
        "nt_hash": nt_hash.hex(),
        "ntowfv2": ntowfv2.hex(),
        "nt_response": nt_response.hex(),
        "key_exchange_key": key_exchange_key.hex(),
        "encrypted_session_key": crypto.rc4k(key_exchange_key, session_key).hex(),
    }
    for usage, name in [("initiate", "client"), ("accept", "server")]:
        sign_key = crypto.signkey(flags, session_key, usage)
        seal_key = crypto.sealkey(flags, session_key, usage)
        ciphertext, signature = seal(flags, crypto.rc4init(seal_key), sign_key, 0, plaintext)
        result[name] = {
            "sign_key": sign_key.hex(),
            "seal_key": seal_key.hex(),
            "ciphertext": ciphertext.hex(),
            "signature": signature.hex(),
        }
    return result


def make_deterministic(first_random_byte, workstation):
    """Successive os.urandom() calls return 0x01 bytes, then 0x02 bytes…"""
    counter = iter(range(first_random_byte, 256))
    os.urandom = lambda size: bytes([next(counter)]) * size
    ntlm.socket.gethostname = lambda: "server"
    messages.Version.get_current = staticmethod(lambda: messages.Version())
    messages.FileTime.now = classmethod(lambda cls, tz=None: messages.FileTime.unpack(TIMESTAMP))
    os.environ["NETBIOS_COMPUTER_NAME"] = workstation


def create_client(username, hostname):
    service = "HTTP" if hostname else None  # no hostname and no service: empty MsvAvTargetName
    return spnego.client(
        username,
        "Password",
        hostname=hostname,
        service=service,
        protocol="ntlm",
        options=spnego.NegotiateOptions.use_ntlm,
    )


def handshake(username, hostname, workstation):
    """A complete exchange between a pyspnego initiator and a pyspnego acceptor."""
    # server challenge = 01…, client challenge = 02…, session key = 03…
    make_deterministic(1, workstation)

    with tempfile.NamedTemporaryFile("w", suffix=".txt") as user_file:
        user_file.write("Domain:User:Password\n:User:Password\n")
        user_file.flush()
        os.environ["NTLM_USER_FILE"] = user_file.name

        client = create_client(username, hostname)
        server = spnego.server(protocol="ntlm", options=spnego.NegotiateOptions.use_ntlm)

        negotiate = client.step()
        challenge = server.step(negotiate)
        authenticate = client.step(challenge)
        server.step(authenticate)  # checks the NT response and the MIC
        assert client.complete and server.complete

    def exchange(sender, receiver, texts):
        wrapped = []
        for text in texts:
            token = sender.wrap(text.encode(), encrypt=True).data
            assert receiver.unwrap(token).data == text.encode()
            wrapped.append({"plaintext": text, "signature": token[:16].hex(), "ciphertext": token[16:].hex()})
        return wrapped

    return {
        "negotiate": negotiate.hex(),
        "challenge": challenge.hex(),
        "authenticate": authenticate.hex(),
        "session_key": client.session_key.hex(),
        "client_to_server": exchange(client, server, ["first request", "", "third request"]),
        "server_to_client": exchange(server, client, ["first response", "second response"]),
    }


def challenge_with_av_flags():
    """The answer of a pyspnego initiator to a challenge that already has MsvAvFlags."""
    # client challenge = 02…, session key = 03…
    make_deterministic(2, "")

    target_info = messages.TargetInfo()
    target_info[messages.AvId.nb_computer_name] = "SERVER"
    target_info[messages.AvId.flags] = messages.AvFlags.constrained
    target_info[messages.AvId.timestamp] = messages.FileTime.unpack(TIMESTAMP)
    challenge = messages.Challenge(
        0xE2888235, b"\x01" * 8, target_name="SERVER", target_info=target_info, version=messages.Version()
    ).pack()

    client = create_client("User", None)
    client.step()
    return {"challenge": challenge.hex(), "authenticate": client.step(challenge).hex()}


print(
    json.dumps(
        {
            "primitives": primitives(),
            "ms_nlmp_4_2_4": ms_nlmp_4_2_4(),
            "handshake_full": handshake("Domain\\User", "host.example", "CLIENT"),
            "handshake_minimal": handshake("User", None, ""),
            "challenge_with_av_flags": challenge_with_av_flags(),
        },
        indent=2,
    )
)
