// Type augmentation so the jest-axe matcher `toHaveNoViolations` is recognized
// on Vitest's `expect`. jest-axe ships Jest-oriented types, so we declare the
// matcher directly against Vitest's Assertion interfaces here.
import "vitest";

declare module "vitest" {
  interface Assertion {
    toHaveNoViolations(): void;
  }
  interface AsymmetricMatchersContaining {
    toHaveNoViolations(): void;
  }
}
