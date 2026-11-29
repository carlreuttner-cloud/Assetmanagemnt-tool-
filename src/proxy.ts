import { NextResponse, type NextRequest } from "next/server";

/**
 * Gibt den aufgerufenen Pfad als Kopfzeile an die Seiten und Server-Aktionen weiter, damit
 * `pruefeZugriff` ausgeblendete Reiter auf dem Server sperren kann. Ein vom Browser
 * mitgeschickter Wert wird immer überschrieben.
 */
export function proxy(request: NextRequest) {
  const kopf = new Headers(request.headers);
  kopf.set("x-app-pfad", request.nextUrl.pathname);
  return NextResponse.next({ request: { headers: kopf } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
