from __future__ import annotations

import argparse
import os
import sys

from .config.loader import ensure_dotenv_secret


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pyivance", description="Pyivance CLI utilities")
    sub = parser.add_subparsers(dest="command")

    sec = sub.add_parser("init-secret", help="Generate or show IVANCE_SECRET in .env for devivance")
    sec.add_argument("--cwd", default=os.getcwd(), help="Project working directory containing .env")
    sec.add_argument("--env-var", default="IVANCE_SECRET", help="Environment variable name (default: IVANCE_SECRET)")
    sec.add_argument("--secret", default=None, help="Explicit secret value instead of random token")
    sec.add_argument("--show", action="store_true", help="Print secret value even when already present")

    args = parser.parse_args(argv)
    if args.command == "init-secret":
        res = ensure_dotenv_secret(args.cwd, env_var_name=args.env_var, secret=args.secret)
        verb = "Generated" if res["created"] else "Using existing"
        print(f"[Pyivance] {verb} {args.env_var} in {res['envPath']}")
        if args.show or res["created"]:
            print(f"{args.env_var}={res['secret']}")
        return 0

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
