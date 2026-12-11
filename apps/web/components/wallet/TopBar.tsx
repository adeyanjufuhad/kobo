"use client";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import Link from "next/link";
import { Icon } from "../ui/Icon";

/** Screen title under the app header, with a back button (except home). */
export function TopBar({ title, back = "/app" }: { title: string; back?: string | null }) {
  return (
    <div className="w-top">
      {back ? (
        <Link href={back} className="w-top-back" aria-label="Back">
          <Icon icon={ArrowLeft01Icon} size={20} />
        </Link>
      ) : null}
      <h1 className="w-top-title">{title}</h1>
    </div>
  );
}
