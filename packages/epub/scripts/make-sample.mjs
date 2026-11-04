import { zipSync, strToU8 } from "fflate";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const outDir = resolve(process.cwd(), "../../tmp");
mkdirSync(outDir, { recursive: true });

const files = {
  mimetype: strToU8("application/epub+zip"),
  "META-INF/container.xml": strToU8(
    `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  ),
  "OEBPS/content.opf": strToU8(
    `<?xml version="1.0"?><package version="3.0" unique-identifier="uid" xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Sample Desert Tale</dc:title><dc:creator>Libris Demo</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="c1" href="chap1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="chap2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
  ),
  "OEBPS/chap1.xhtml": strToU8(
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Arrival</title></head><body><h1>Arrival</h1><p>He finally returned to the city he had left twenty years ago.</p><p>The streets remembered him better than he remembered them.</p></body></html>`,
  ),
  "OEBPS/chap2.xhtml": strToU8(
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>The Desert</title></head><body><h1>The Desert</h1><p>The desert stretched beyond the horizon.</p><p>He knew that the journey had only begun.</p></body></html>`,
  ),
};

const zipped = zipSync(files);
const out = resolve(outDir, "sample.epub");
writeFileSync(out, zipped);
console.log("wrote", out, zipped.length, "bytes");
