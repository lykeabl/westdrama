// Sends old WordPress addresses (posters with QR codes, Facebook posts, bookmarks) to the
// matching new page. Everything else is served straight from dist/ by Cloudflare.
import redirects from "./dist/redirects.json";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;
    const id = searchParams.get("page_id") || searchParams.get("p");
    if (id) {
      const key = `/?${searchParams.has("page_id") ? "page_id" : "p"}=${id}`;
      return Response.redirect(new URL(redirects[key] || "/", url), 301);
    }
    if (pathname.startsWith("/wp-content/uploads/"))
      return Response.redirect(new URL(pathname.replace("/wp-content/uploads/", "/media/wp/"), url), 301);
    if (pathname === "/feed/" || pathname === "/feed") return Response.redirect(new URL("/news/feed.xml", url), 301);
    if (pathname.startsWith("/wp-admin") || pathname === "/wp-login.php") return new Response("Not here any more.", { status: 410 });
    return env.ASSETS.fetch(request);
  },
};
