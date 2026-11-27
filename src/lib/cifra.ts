import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Cifra segredos de terceiros (ex.: token do WhatsApp) para guardar no banco.
 * AES-256-GCM com chave derivada do AUTH_SECRET: quem lê o banco sem o segredo do servidor não consegue usar o token.
 * Se o AUTH_SECRET mudar, os tokens salvos deixam de abrir e precisam ser cadastrados de novo.
 */
function chave(segredo = process.env.AUTH_SECRET): Buffer {
  if (!segredo) throw new Error("AUTH_SECRET não definido");
  return Buffer.from(hkdfSync("sha256", segredo, "troca-rapida", "segredos-de-terceiros", 32));
}

export function cifrar(texto: string, segredo?: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(segredo), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(".");
}

export function decifrar(cifrado: string, segredo?: string): string {
  const [versao, iv, tag, dados] = cifrado.split(".");
  if (versao !== "v1" || !iv || !tag || !dados) throw new Error("Segredo cifrado em formato desconhecido");
  const d = createDecipheriv("aes-256-gcm", chave(segredo), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
}
