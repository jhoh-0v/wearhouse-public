from __future__ import annotations

import json
import unittest
from pathlib import Path

from ai.pipelines.diagnose_rocm_runtime import diagnose_rocm_runtime, parse_pip_show


class RocmRuntimeDiagnosticTest(unittest.TestCase):
    def test_parse_pip_show_reads_multiple_packages(self) -> None:
        payload = """Name: torch
Version: 2.9.1+rocm7.2.1
Location: C:\\venv\\Lib\\site-packages
---
Name: rocm-sdk-core
Version: 7.2.1
Location: C:\\venv\\Lib\\site-packages
"""

        packages = parse_pip_show(payload)

        self.assertEqual("2.9.1+rocm7.2.1", packages["torch"]["Version"])
        self.assertEqual("7.2.1", packages["rocm-sdk-core"]["Version"])

    def test_diagnostic_reports_process_crash_and_missing_expected_gpu(self) -> None:
        def runner(args, timeout_seconds):
            command = list(args)
            if command[1:3] == ["-m", "pip"]:
                return {
                    "exit_code": 0,
                    "stdout": """Name: torch
Version: 2.9.1+rocm7.2.1
Location: C:\\venv\\Lib\\site-packages
---
Name: rocm-sdk-core
Version: 7.2.1
Location: C:\\venv\\Lib\\site-packages
""",
                    "stderr": "",
                }
            if command[-1].startswith("import json,platform"):
                return {
                    "exit_code": 0,
                    "stdout": json.dumps({"executable": command[0], "version": "3.12.10"}),
                    "stderr": "",
                }
            if command[-1].startswith("import json,site"):
                return {
                    "exit_code": 0,
                    "stdout": json.dumps([]),
                    "stderr": "",
                }
            if command[0] == "powershell":
                if "Get-PnpDevice" in command[-1]:
                    return {
                        "exit_code": 0,
                        "stdout": json.dumps([
                            {
                                "FriendlyName": "AMD Radeon RX 9070 XT",
                                "Status": "Unknown",
                                "Problem": "CM_PROB_PHANTOM",
                                "InstanceId": "PCI\\VEN_1002&DEV_7550",
                            },
                            {
                                "FriendlyName": "AMD Radeon(TM) Graphics",
                                "Status": "OK",
                                "Problem": "CM_PROB_NONE",
                                "InstanceId": "PCI\\VEN_1002&DEV_13C0",
                            },
                        ]),
                        "stderr": "",
                    }
                return {
                    "exit_code": 0,
                    "stdout": json.dumps({"Name": "AMD Radeon(TM) Graphics", "AdapterRAM": 536870912}),
                    "stderr": "",
                }
            if command[1:4] == ["-m", "ai.pipelines.check_training_device"]:
                return {"exit_code": -1073741819, "stdout": "", "stderr": ""}
            return {"exit_code": 0, "stdout": "{}", "stderr": ""}

        report = diagnose_rocm_runtime(Path("python.exe"), require_expected_gpu=True, runner=runner)
        codes = {finding["code"] for finding in report["findings"]}

        self.assertFalse(report["passed"])
        self.assertIn("rocm_torch_probe_process_failed", codes)
        self.assertIn("expected_discrete_gpu_not_visible", codes)
        self.assertIn("expected_discrete_gpu_disconnected", codes)


if __name__ == "__main__":
    unittest.main()
