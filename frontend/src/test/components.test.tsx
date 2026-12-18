import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DemoModeBanner, EmptyState, Card, CardHeader } from "@/components/ui/primitives";
import { formatHectares, formatNumber, getStatusColor } from "@/lib/utils";
import LoginPage from "@/app/login/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/login",
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    setSession: vi.fn(),
    user: null,
    organization: null,
    demoModeEnabled: true,
    sentinelHubConfigured: false,
    loading: false,
  }),
}));

describe("TERAVIX UI Primitives & Utilities", () => {
  it("formats hectares and numbers accurately", () => {
    expect(formatHectares(1250.456)).toBe("1,250.46 ha");
    expect(formatHectares(null)).toBe("—");
    expect(formatNumber(0.7145, 3)).toBe("0.715");
    expect(getStatusColor("HEALTHY")).toBe("#21B58A");
    expect(getStatusColor("CRITICAL")).toBe("#D9534F");
  });

  it("renders DemoModeBanner only when demoMode is true", () => {
    const { rerender } = render(<DemoModeBanner demoMode={false} />);
    expect(screen.queryByText(/DEMO MODE ACTIVE/i)).not.toBeInTheDocument();

    rerender(<DemoModeBanner demoMode={true} />);
    expect(screen.getByText(/DEMO MODE ACTIVE/i)).toBeInTheDocument();
  });

  it("renders EmptyState and CardHeader cleanly", () => {
    render(
      <Card>
        <CardHeader title="Vegetation Index" subtitle="Sentinel-2 L2A" />
        <EmptyState title="No Scenes" description="Run a catalog search." />
      </Card>
    );
    expect(screen.getByText("Vegetation Index")).toBeInTheDocument();
    expect(screen.getByText("No Scenes")).toBeInTheDocument();
  });

  it("renders LoginPage with Sign In and Register Organization tabs", () => {
    render(<LoginPage />);
    expect(screen.getByText("Monitor Vegetation. Understand Plantation Changes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign In" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Register Organization" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Enter Demo Workspace/i })).toBeInTheDocument();
  });
});
