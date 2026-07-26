"use client";

import Image from "next/image";
import { useState } from "react";
import { subjectTitle, useI18n } from "@/lib/i18n";
import type { Subject } from "@/lib/types";

export function CoverImage({
  subject,
  sizes,
  eager = false,
}: {
  subject: Pick<Subject, "id" | "image" | "name" | "nameCn">;
  sizes: string;
  eager?: boolean;
}) {
  const { locale } = useI18n();
  const [failedId, setFailedId] = useState<number | null>(null);
  const title = subjectTitle(subject, locale);
  const failed = failedId === subject.id;

  if (!subject.image || failed) {
    return <div className="cover-placeholder"><span>{title.slice(0, 1)}</span></div>;
  }

  return (
    <Image
      src={`/api/covers/${subject.id}.jpg`}
      alt={`${title} 封面`}
      fill
      sizes={sizes}
      unoptimized
      loading={eager ? "eager" : "lazy"}
      onError={() => setFailedId(subject.id)}
    />
  );
}
