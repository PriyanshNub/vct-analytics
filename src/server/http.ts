import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { parseId, parseParams, ValidationError } from "@/server/params";

// The two shapes every JSON route in this app takes. A route file only says
// what to validate and which query function to call.

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Runs a handler and maps known errors to clean JSON responses. */
async function respond(handler: () => Promise<unknown>): Promise<NextResponse> {
  try {
    return NextResponse.json(await handler());
  } catch (err) {
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    console.error(err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

/** A list/search endpoint: validate the query string, then run the query. */
export function queryRoute<S extends z.ZodTypeAny>(schema: S, query: (params: z.infer<S>) => Promise<unknown>) {
  return (req: NextRequest) => respond(async () => query(parseParams(schema, req.nextUrl.searchParams)));
}

/** A `/resource/[id]` endpoint: 404 for a bad or unknown id. */
export function detailRoute(resource: string, load: (id: number) => Promise<unknown>) {
  return (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
    respond(async () => {
      const { id: raw } = await params;
      const id = parseId(raw);
      if (id === null) throw new NotFoundError(`Invalid ${resource.toLowerCase()} id "${raw}"`);

      const result = await load(id);
      if (!result) throw new NotFoundError(`${resource} ${id} not found`);
      return result;
    });
}
