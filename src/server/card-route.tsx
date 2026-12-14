import type { ReactElement } from "react";
import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import { CARD_SIZE } from "@/components/cards/stat-card-image";
import { loadCardFonts } from "@/server/card-fonts";
import { parseId } from "@/server/params";

/** A route that loads one player or team and returns their card as a PNG. */
export function cardRoute<T>(
  resource: string,
  load: (id: number) => Promise<T | null>,
  render: (card: T) => ReactElement,
) {
  return async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const id = parseId((await params).id);
    if (id === null) return new Response(`Invalid ${resource.toLowerCase()} id`, { status: 400 });

    const card = await load(id);
    if (!card) return new Response(`${resource} not found`, { status: 404 });

    return new ImageResponse(render(card), { ...CARD_SIZE, fonts: await loadCardFonts() });
  };
}
