from __future__ import annotations

import json
import unittest

from ai.pipelines.diagnose_windows_gpu_visibility import diagnose_windows_gpu_visibility


class WindowsGpuVisibilityDiagnosticTest(unittest.TestCase):
    def test_reports_expected_gpu_present_but_not_started_and_directml_igpu(self) -> None:
        def runner(args, timeout_seconds):
            command = list(args)
            if command[0] == "powershell" and "Get-CimInstance" in command[-1]:
                return {
                    "exit_code": 0,
                    "stdout": json.dumps({
                        "Name": "AMD Radeon(TM) Graphics",
                        "AdapterRAM": 536870912,
                        "DriverVersion": "32.0.21043.12001",
                        "Status": "OK",
                    }),
                    "stderr": "",
                }
            if command[0] == "powershell" and "Get-PnpDevice" in command[-1]:
                return {
                    "exit_code": 0,
                    "stdout": json.dumps([
                        {
                            "FriendlyName": "AMD Radeon RX 9070 XT",
                            "Status": "Unknown",
                            "Problem": 45,
                            "IsPresent": False,
                            "HasProblem": False,
                            "DriverVersion": "32.0.31019.2002",
                            "InstanceId": "PCI\\VEN_1002&DEV_7550",
                        },
                        {
                            "FriendlyName": "AMD Radeon(TM) Graphics",
                            "Status": "OK",
                            "Problem": 0,
                            "IsPresent": True,
                            "HasProblem": False,
                            "DriverVersion": "32.0.21043.12001",
                            "InstanceId": "PCI\\VEN_1002&DEV_13C0",
                        },
                    ]),
                    "stderr": "",
                }
            return {"exit_code": 0, "stdout": "{}", "stderr": ""}

        report = diagnose_windows_gpu_visibility(
            expected_gpu_terms=("9070",),
            training_runtime_report={
                "directml_available": True,
                "directml_imported": True,
                "backend_used": "directml",
                "device_name": "AMD Radeon(TM) Graphics",
                "gpu_available": True,
            },
            require_expected_gpu=True,
            runner=runner,
        )
        codes = {finding["code"] for finding in report["findings"]}

        self.assertFalse(report["passed"])
        self.assertIn("expected_gpu_not_in_active_video_controllers", codes)
        self.assertIn("expected_gpu_present_but_not_started", codes)
        self.assertIn("directml_is_using_non_expected_gpu", codes)
        self.assertIn("fix_windows_device_manager_or_driver_until_expected_gpu_status_is_ok", report["next_actions"])
        inactive_gpu = report["inactive_matching_pnp_display_devices"][0]
        self.assertIs(inactive_gpu["IsPresent"], False)
        self.assertEqual("32.0.31019.2002", inactive_gpu["DriverVersion"])
        self.assertIn("is_present", report["findings"][1]["message"])

    def test_passes_when_expected_gpu_is_active_and_directml_uses_it(self) -> None:
        def runner(args, timeout_seconds):
            command = list(args)
            if command[0] == "powershell" and "Get-CimInstance" in command[-1]:
                return {
                    "exit_code": 0,
                    "stdout": json.dumps({
                        "Name": "AMD Radeon RX 9070 XT",
                        "AdapterRAM": 17179869184,
                        "DriverVersion": "32.0.21043.12001",
                        "Status": "OK",
                    }),
                    "stderr": "",
                }
            if command[0] == "powershell" and "Get-PnpDevice" in command[-1]:
                return {
                    "exit_code": 0,
                    "stdout": json.dumps({
                        "FriendlyName": "AMD Radeon RX 9070 XT",
                        "Status": "OK",
                        "Problem": 0,
                        "IsPresent": True,
                        "HasProblem": False,
                        "InstanceId": "PCI\\VEN_1002&DEV_7550",
                    }),
                    "stderr": "",
                }
            return {"exit_code": 0, "stdout": "{}", "stderr": ""}

        report = diagnose_windows_gpu_visibility(
            expected_gpu_terms=("9070",),
            training_runtime_report={
                "directml_available": True,
                "directml_imported": True,
                "backend_used": "directml",
                "device_name": "AMD Radeon RX 9070 XT",
                "gpu_available": True,
            },
            require_expected_gpu=True,
            runner=runner,
        )

        self.assertTrue(report["passed"])
        self.assertEqual(["gpu_visibility_evidence_is_current"], report["next_actions"])


if __name__ == "__main__":
    unittest.main()
