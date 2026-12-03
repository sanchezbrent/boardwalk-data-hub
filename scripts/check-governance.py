"""Check the governance-only bootstrap before the application CI exists on main."""
import os
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[1]
allowed_changes = {".github/CODEOWNERS", ".github/workflows/ci.yml", "scripts/check-governance.py"}
baseline_files = {
    ".github/CODEOWNERS", ".github/workflows/codeql.yml", ".gitignore",
    ".node-version", "AGENTS.md", "CONTRIBUTING.md", "LICENSE", "README.md",
    "SECURITY.md", "src/host-api-version.ts",
}

def git(*args):
    return subprocess.check_output(["git", *args], cwd=root, text=True).strip()

base, head = os.environ["BASE_SHA"], os.environ["HEAD_SHA"]
assert all(re.fullmatch(r"[a-f0-9]{40}", value) and value != "0" * 40 for value in [base, head]), "Use exact comparison commits"
assert git("rev-parse", "HEAD") == head, "Check the selected PR head"
changed = set(git("diff", "--name-only", base, head).splitlines())
assert changed <= allowed_changes, "The bootstrap check permits only the code-owner/CI setup"
tracked = set(git("ls-tree", "-r", "--name-only", head).splitlines())
assert tracked <= baseline_files | allowed_changes, "Application work must use the complete project CI"
assert not (root / "package.json").exists(), "The application requires its complete Node/browser checks"
owners = [line.split() for line in (root / ".github/CODEOWNERS").read_text().splitlines() if line.strip() and not line.lstrip().startswith("#")]
assert owners == [["*", "@sanchezbrent", "@jamditis"]], "Both existing maintainers must own every path"
for file in tracked:
    data = (root / file).read_bytes()
    assert b"\x00" not in data and data.endswith(b"\n"), f"Invalid text file: {file}"
workflow = (root / ".github/workflows/ci.yml").read_text()
assert "persist-credentials: false" in workflow
assert re.findall(r"uses:\s+(\S+)", workflow) == ["actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803"]
assert not re.search(r"pull_request_target|secrets\.|self-hosted|contents: write|id-token:", workflow)
compile((root / "scripts/check-governance.py").read_text(), "check-governance.py", "exec")
print("Governance-only change, code owners, text files and pinned read-only workflow passed.")
