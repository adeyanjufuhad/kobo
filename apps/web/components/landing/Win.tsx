import type { ReactNode } from "react";
import { SquareLock02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/ui/Icon";

/** Small browser window, cropped by its tile (Lumo's Win). */
export function Win({
  url,
  className = "",
  children,
}: {
  url: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`win ${className}`}>
      <div className="win-bar">
        <span className="lights">
          <i />
          <i />
          <i />
        </span>
        <span className="win-url">
          <Icon icon={SquareLock02Icon} size={11} /> {url}
        </span>
      </div>
      <div className="win-body">{children}</div>
    </div>
  );
}
