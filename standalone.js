import { readFileSync, writeFileSync } from "node:fs";
const read = (file) => readFileSync("dist/" + file, "utf8");
const html = read("index.html")
  .replace(
    /<script[^>]*src="\/([^"]+)"[^>]*><\/script>/,
    (_, file) => '<script type="module">' + read(file) + "</script>",
  )
  .replace(
    /<link[^>]*href="\/([^"]+\.css)"[^>]*>/,
    (_, file) => "<style>" + read(file) + "</style>",
  );
writeFileSync("Packwise.html", html);
