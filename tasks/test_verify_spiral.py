import contextlib
import io
import unittest
from unittest.mock import patch

import verify_spiral


class RegisterTest(unittest.TestCase):
    def read(self):
        with contextlib.redirect_stdout(io.StringIO()):
            return verify_spiral.verify(False)

    def test_first_gate_rejects_each_unfinished_state_and_missing_case(self):
        rows = [dict(row, State="Pass") for row in self.read()]
        with contextlib.redirect_stdout(io.StringIO()):
            verify_spiral.require_first(rows)
        for case_id in ("ER2-C", "SYS-01", "UX-06-2-P-en", "AUTH-105-I"):
            with self.subTest(case_id=case_id):
                row = next(item for item in rows if item["ID"] == case_id)
                for state in ("Open", "In progress", "Fail", "Blocked"):
                    with (
                        patch.dict(row, State=state),
                        self.assertRaisesRegex(SystemExit, "remains open"),
                    ):
                        verify_spiral.require_first(rows)
                with (
                    patch.dict(row, Spiral="2"),
                    self.assertRaisesRegex(SystemExit, "Missing"),
                ):
                    verify_spiral.require_first(rows)

    def test_unsafe_or_mismatched_evidence_fails(self):
        read = verify_spiral.read_rows
        for change in ({"Scope": "False"}, {"Unchanged": "False"}, {"Actual": "500"}):

            def altered(name, change=change):
                rows = read(name)
                if name == "evidence/guard-checks.csv":
                    rows[0].update(change)
                return rows

            with (
                self.subTest(change=change),
                patch.object(verify_spiral, "read_rows", altered),
                self.assertRaisesRegex(ValueError, "Failed or duplicate guard"),
            ):
                self.read()


if __name__ == "__main__":
    unittest.main()
