/** Small PDFs built in the test, so nothing binary is committed. */
import { createHash } from "node:crypto";

const PAD = Buffer.from("28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a", "hex");
const md5 = (...parts: Buffer[]) => createHash("md5").update(Buffer.concat(parts)).digest();

function rc4(key: Buffer, data: Buffer) {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = Buffer.alloc(data.length);
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[n] = data[n] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

export function makePdf({ pages = 3, title = "", author = "", password = "" } = {}) {
  const id = md5(Buffer.from(`${title}|${pages}|${password}`));
  const pad = (p: string) => Buffer.concat([Buffer.from(p, "latin1"), PAD]).subarray(0, 32);
  const P = Buffer.from([0xfc, 0xff, 0xff, 0xff]);
  const O = rc4(md5(pad("owner-secret")).subarray(0, 5), pad(password));
  const key = md5(pad(password), O, P, id).subarray(0, 5);
  const U = rc4(key, PAD);
  const secret = (num: number, data: Buffer) =>
    password ? rc4(md5(key, Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0])).subarray(0, 10), data) : data;

  const font = 3;
  const info = 4;
  const encrypt = 5;
  const first = password ? 6 : 5;
  const objects: Buffer[] = [];
  const put = (num: number, body: string | Buffer) => (objects[num] = Buffer.from(body as string, "latin1"));
  const kids = Array.from({ length: pages }, (_, i) => `${first + i * 2} 0 R`).join(" ");
  put(1, "<< /Type /Catalog /Pages 2 0 R >>");
  put(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  put(font, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const text = (value: string) => `<${secret(info, Buffer.from(value, "latin1")).toString("hex")}>`;
  put(info, `<< ${title ? `/Title ${text(title)}` : ""} ${author ? `/Author ${text(author)}` : ""} >>`);
  if (password) {
    put(encrypt, `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${O.toString("hex")}> /U <${U.toString("hex")}> >>`);
  }
  for (let i = 0; i < pages; i++) {
    const page = first + i * 2;
    const content = page + 1;
    const stream = secret(content, Buffer.from(`BT /F1 36 Tf 60 700 Td (Page ${i + 1} of the test book) Tj ET`));
    put(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
    objects[content] = Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`), stream, Buffer.from("\nendstream")]);
  }

  const chunks = [Buffer.from("%PDF-1.4\n")];
  const offsets: number[] = [];
  let at = chunks[0].length;
  for (let num = 1; num < objects.length; num++) {
    if (!objects[num]) continue;
    const chunk = Buffer.concat([Buffer.from(`${num} 0 obj\n`), objects[num], Buffer.from("\nendobj\n")]);
    offsets[num] = at;
    at += chunk.length;
    chunks.push(chunk);
  }
  const rows = Array.from({ length: objects.length }, (_, num) =>
    offsets[num] === undefined ? "0000000000 65535 f \n" : `${String(offsets[num]).padStart(10, "0")} 00000 n \n`,
  ).join("");
  const enc = password ? `/Encrypt ${encrypt} 0 R` : "";
  chunks.push(
    Buffer.from(
      `xref\n0 ${objects.length}\n${rows}trailer\n<< /Size ${objects.length} /Root 1 0 R /Info ${info} 0 R ${enc} /ID [<${id.toString("hex")}> <${id.toString("hex")}>] >>\nstartxref\n${at}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(chunks);
}

export const asFile = (name: string, buffer: Buffer) => ({ name, mimeType: "application/pdf", buffer });
