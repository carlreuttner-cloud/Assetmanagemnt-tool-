/** Ersatz für Next.js-Hilfen außerhalb des Webservers (siehe ohne-next.cjs). Seitenfunktionen brechen mit klarem Fehler ab. */
const nurWebserver = (name) => () => {
  throw new Error(`${name} gibt es nur im Webserver`);
};
module.exports = {
  notFound: nurWebserver("notFound"),
  redirect: nurWebserver("redirect"),
  permanentRedirect: nurWebserver("permanentRedirect"),
  cookies: nurWebserver("cookies"),
  headers: nurWebserver("headers"),
  // Kein Seiten-Cache außerhalb des Webservers: nichts zu tun
  unstable_rethrow: () => undefined,
  refresh: () => undefined,
  revalidatePath: () => undefined,
  revalidateTag: () => undefined,
};
