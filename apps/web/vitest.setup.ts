// Vitest setup: registers jest-dom matchers (toBeInTheDocument, etc.) and the
// jest-axe accessibility matcher (toHaveNoViolations) for all tests.
import "@testing-library/jest-dom/vitest";
import { expect } from "vitest";
import { toHaveNoViolations } from "jest-axe";

expect.extend(toHaveNoViolations);
