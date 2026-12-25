import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { toUser, ROLES_CLAIM } from "@/lib/auth/user";
import { UserMenu } from "./user-menu";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const links = () => screen.queryAllByRole("link").map((l) => l.textContent);
const show = (roles?: string[]) =>
  render(
    <ul>
      <UserMenu
        canSignIn
        user={roles ? toUser({ sub: "a|1", [ROLES_CLAIM]: roles }) : null}
      />
    </ul>
  );

describe("UserMenu", () => {
  it("offers sign-in to visitors", () => {
    show();
    expect(links()).toEqual(["Sign in"]);
  });

  it("shows Admin only to admins", async () => {
    const customer = show([]);
    expect(links()).toEqual(["Account", "Sign out"]);
    customer.unmount();
    const { container } = show(["admin"]);
    expect(links()).toEqual(["Admin", "Account", "Sign out"]);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows nothing when sign-in isn't set up", () => {
    render(<UserMenu user={null} canSignIn={false} />);
    expect(links()).toEqual([]);
  });
});
