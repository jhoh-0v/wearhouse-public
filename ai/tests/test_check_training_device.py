from __future__ import annotations

import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from ai.pipelines.check_training_device import check_device


class TrainingDeviceCheckTest(unittest.TestCase):
    def test_reports_torch_import_failure_without_raising(self) -> None:
        with patch.dict(sys.modules, {"torch": None}):
            report = check_device()

        self.assertFalse(report["torch_available"])
        self.assertIn("torch import failed", report["error"])

    def test_defaults_to_cpu_even_when_gpu_is_available(self) -> None:
        fake_torch = FakeTorch(cuda_available=True)
        with patch.dict(sys.modules, {"torch": fake_torch}):
            report = check_device(run_matmul=True, max_gpu_memory_fraction=0.2)

        self.assertTrue(report["torch_available"])
        self.assertTrue(report["cuda_available"])
        self.assertEqual("cpu", report["backend_used"])
        self.assertFalse(report["gpu_available"])
        self.assertEqual(0, fake_torch.randn_calls)
        self.assertIsNone(report["memory_fraction_applied"])

    def test_probe_only_does_not_run_matmul_on_available_gpu(self) -> None:
        fake_torch = FakeTorch(cuda_available=True)
        with patch.dict(sys.modules, {"torch": fake_torch}):
            report = check_device(backend="auto", run_matmul=False, max_gpu_memory_fraction=0.2)

        self.assertTrue(report["torch_available"])
        self.assertTrue(report["cuda_available"])
        self.assertEqual("probe_only", report["mode"])
        self.assertEqual(0, fake_torch.randn_calls)
        self.assertEqual(0.2, report["memory_fraction_applied"])

    def test_matmul_is_blocked_when_matrix_exceeds_limit(self) -> None:
        fake_torch = FakeTorch(cuda_available=True)
        with patch.dict(sys.modules, {"torch": fake_torch}):
            report = check_device(backend="auto", matrix_size=1024, max_matrix_size=128, run_matmul=True)

        self.assertEqual("blocked", report["mode"])
        self.assertEqual(0, fake_torch.randn_calls)

    def test_matmul_runs_only_when_explicitly_requested(self) -> None:
        fake_torch = FakeTorch(cuda_available=True)
        with patch.dict(sys.modules, {"torch": fake_torch}):
            report = check_device(backend="auto", matrix_size=16, max_matrix_size=128, run_matmul=True)

        self.assertEqual("matmul", report["mode"])
        self.assertEqual(2, fake_torch.randn_calls)
        self.assertIsNotNone(report["matmul_elapsed_seconds"])
        self.assertEqual(1.0, report["result_checksum"])

    def test_reports_directml_backend_when_available(self) -> None:
        fake_torch = FakeTorch(cuda_available=False)
        fake_directml = FakeDirectML()
        with patch.dict(sys.modules, {"torch": fake_torch, "torch_directml": fake_directml}):
            report = check_device(backend="directml", run_matmul=False)

        self.assertTrue(report["torch_available"])
        self.assertFalse(report["cuda_available"])
        self.assertTrue(report["directml_available"])
        self.assertTrue(report["directml_imported"])
        self.assertIsNone(report["directml_import_error"])
        self.assertIsNone(report["backend_unavailable_reason"])
        self.assertTrue(report["gpu_available"])
        self.assertEqual("directml", report["backend_used"])
        self.assertEqual("AMD Radeon DirectML Test GPU", report["device_name"])
        self.assertEqual(0, fake_torch.randn_calls)

    def test_directml_matmul_runs_only_when_explicitly_requested(self) -> None:
        fake_torch = FakeTorch(cuda_available=False)
        fake_directml = FakeDirectML()
        with patch.dict(sys.modules, {"torch": fake_torch, "torch_directml": fake_directml}):
            report = check_device(backend="directml", matrix_size=16, max_matrix_size=128, run_matmul=True)

        self.assertEqual("matmul", report["mode"])
        self.assertEqual("directml:0", fake_torch.devices[-1])
        self.assertEqual(2, fake_torch.randn_calls)

    def test_directml_selects_expected_discrete_gpu_by_name(self) -> None:
        fake_torch = FakeTorch(cuda_available=False)
        fake_directml = FakeDirectML([
            "AMD Radeon(TM) Graphics",
            "AMD Radeon RX 9070 XT",
        ])
        with patch.dict(sys.modules, {"torch": fake_torch, "torch_directml": fake_directml}):
            report = check_device(
                backend="directml",
                matrix_size=16,
                max_matrix_size=128,
                run_matmul=True,
                directml_device_name_contains="9070",
            )

        self.assertEqual(1, report["directml_device_index"])
        self.assertEqual("AMD Radeon RX 9070 XT", report["device_name"])
        self.assertEqual("directml:1", fake_torch.devices[-1])

    def test_directml_request_falls_back_to_cpu_when_unavailable(self) -> None:
        fake_torch = FakeTorch(cuda_available=False)
        with patch.dict(sys.modules, {"torch": fake_torch, "torch_directml": None}):
            report = check_device(backend="directml", run_matmul=False)

        self.assertFalse(report["gpu_available"])
        self.assertFalse(report["directml_available"])
        self.assertFalse(report["directml_imported"])
        self.assertIn("torch_directml", report["directml_import_error"])
        self.assertEqual("cpu", report["backend_used"])
        self.assertEqual("torch_directml_not_importable", report["backend_unavailable_reason"])

    def test_auto_backend_reports_no_gpu_reason_when_directml_is_not_importable(self) -> None:
        fake_torch = FakeTorch(cuda_available=False)
        with patch.dict(sys.modules, {"torch": fake_torch, "torch_directml": None}):
            report = check_device(backend="auto", run_matmul=False)

        self.assertEqual("cpu", report["backend_used"])
        self.assertEqual("no_gpu_backend_available_torch_directml_not_importable", report["backend_unavailable_reason"])


class FakeTorch:
    __version__ = "2.9.1+rocm-test"
    version = SimpleNamespace(hip="7.2.1")

    def __init__(self, cuda_available: bool) -> None:
        self.cuda = FakeCuda(cuda_available)
        self.randn_calls = 0
        self.devices: list[str] = []

    def device(self, value: str) -> str:
        return value

    def randn(self, shape, device=None):
        self.randn_calls += 1
        self.devices.append(str(device))
        return FakeTensor()


class FakeDirectML:
    def __init__(self, names: list[str] | None = None) -> None:
        self._names = names or ["AMD Radeon DirectML Test GPU"]

    def is_available(self) -> bool:
        return True

    def device_count(self) -> int:
        return len(self._names)

    def device_name(self, index: int = 0) -> str:
        return self._names[index]

    def device(self, index: int = 0) -> str:
        return f"directml:{index}"


class FakeCuda:
    def __init__(self, available: bool) -> None:
        self._available = available
        self.memory_fraction = None

    def is_available(self) -> bool:
        return self._available

    def device_count(self) -> int:
        return 1 if self._available else 0

    def get_device_name(self, index: int) -> str:
        return "AMD Radeon Test GPU"

    def get_device_properties(self, index: int):
        return SimpleNamespace(total_memory=16 * 1024 * 1024 * 1024)

    def memory_allocated(self, index: int) -> int:
        return 0

    def memory_reserved(self, index: int) -> int:
        return 0

    def set_per_process_memory_fraction(self, fraction: float, device=0) -> None:
        self.memory_fraction = fraction

    def synchronize(self) -> None:
        return None


class FakeTensor:
    def __matmul__(self, other):
        return self

    def __getitem__(self, key):
        return self

    def detach(self):
        return self

    def cpu(self):
        return self

    def __float__(self):
        return 1.0


if __name__ == "__main__":
    unittest.main()
