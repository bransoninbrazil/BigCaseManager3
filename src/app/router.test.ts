// @vitest-environment jsdom
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { createRouter, useRoute } from "./router";
import type { Router } from "./router";

function Probe({ router }: { router: Router }): ReturnType<typeof createElement> {
  const [route, go] = useRoute(router);
  return createElement(
    "button",
    { id: "probe", onClick: () => go({ view: "trash" }) },
    route.view,
  );
}

describe("router", () => {
  it("go 与 useRoute", () => {
    const router = createRouter({ view: "flow" });
    const el = document.createElement("div");
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => root.render(createElement(Probe, { router })));
    expect(el.textContent).toBe("flow");
    act(() => router.go({ view: "trash" }));
    expect(el.textContent).toBe("trash");
    act(() => root.unmount());
  });
  it("未注册视图回到 flow", () => {
    const router = createRouter({ view: "nope" });
    router.go({ view: "flow" });
    expect(router.current().view).toBe("flow");
  });
});
