import { describe, expect, it } from "vitest";
import { cifrar, decifrar } from "@/lib/cifra";
import { corpoModelo, custoEstimado, erroDaMeta, faixaDoPeriodo, lerPeriodo, parametrosLembrete, previaLembrete, situacaoTroca, telefoneWhatsapp } from "@/lib/whatsapp";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("telefoneWhatsapp", () => {
  it("põe o 55 no celular com DDD, com ou sem máscara", () => {
    expect(telefoneWhatsapp("(11) 98765-4321")).toBe("5511987654321");
    expect(telefoneWhatsapp("11987654321")).toBe("5511987654321");
    expect(telefoneWhatsapp("+55 11 98765-4321")).toBe("5511987654321");
    expect(telefoneWhatsapp("011 98765-4321")).toBe("5511987654321");
  });
  it("aceita celular antigo de 8 dígitos", () => {
    expect(telefoneWhatsapp("(47) 8765-4321")).toBe("554787654321");
  });
  it("recusa fixo, incompleto, vazio e DDD inválido", () => {
    expect(telefoneWhatsapp("(11) 3456-7890")).toBeNull();
    expect(telefoneWhatsapp("98765-4321")).toBeNull();
    expect(telefoneWhatsapp("")).toBeNull();
    expect(telefoneWhatsapp(null)).toBeNull();
    expect(telefoneWhatsapp("(20) 98765-4321")).toBeNull();
    expect(telefoneWhatsapp("11 88765-4321")).toBeNull(); // 11 dígitos sem o 9
  });
});

describe("parametrosLembrete", () => {
  it("manda primeiro nome, carro, placa e data", () => {
    const p = parametrosLembrete({ nomeCliente: "JOÃO DA SILVA", modelo: "Gol", placa: "ABC-1D23", proximaTrocaData: dia("2026-12-05") });
    expect(p).toEqual(["João", "Gol", "ABC-1D23", "05/12/2026"]);
    expect(previaLembrete(p)).toContain("Olá, João! A troca de óleo do seu Gol, placa ABC-1D23, está prevista para 05/12/2026.");
  });
  it("tira quebras de linha e espaços que a Meta recusa", () => {
    const p = parametrosLembrete({ nomeCliente: "  ", modelo: "Onix\n  Plus\t1.0", placa: "X", proximaTrocaData: dia("2026-01-01") });
    expect(p[0]).toBe("cliente");
    expect(p[1]).toBe("Onix Plus 1.0");
  });
});

describe("corpoModelo", () => {
  it("monta o envio de modelo da Cloud API", () => {
    expect(corpoModelo("5511987654321", "lembrete_troca_oleo", "pt_BR", ["A", "B"])).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "5511987654321",
      type: "template",
      template: {
        name: "lembrete_troca_oleo",
        language: { code: "pt_BR" },
        components: [{ type: "body", parameters: [{ type: "text", text: "A" }, { type: "text", text: "B" }] }],
      },
    });
  });
});

describe("períodos e situação", () => {
  const hoje = dia("2026-11-27");
  it("faixa de cada período", () => {
    expect(faixaDoPeriodo("proximos7", hoje)).toEqual({ de: hoje, ate: dia("2026-12-04") });
    expect(faixaDoPeriodo("ultimos30", hoje)).toEqual({ de: dia("2026-10-28"), ate: hoje });
    expect(faixaDoPeriodo("todas", hoje)).toEqual({ de: null, ate: dia("2026-12-04") });
    expect(lerPeriodo("qualquer")).toBe("proximos7");
    expect(lerPeriodo("ultimos180")).toBe("ultimos180");
  });
  it("texto da situação", () => {
    expect(situacaoTroca(hoje, hoje)).toBe("Vence hoje");
    expect(situacaoTroca(dia("2026-11-28"), hoje)).toBe("Vence amanhã");
    expect(situacaoTroca(dia("2026-12-02"), hoje)).toBe("Vence em 5 dias");
    expect(situacaoTroca(dia("2026-11-17"), hoje)).toBe("Venceu há 10 dias");
    expect(situacaoTroca(dia("2026-05-27"), hoje)).toBe("Venceu há 6 meses");
    expect(situacaoTroca(dia("2022-11-27"), hoje)).toBe("Venceu há 4 anos");
  });
});

describe("custo e erros", () => {
  it("estima o custo em reais", () => {
    expect(custoEstimado(1305).replace(/\s/g, " ")).toBe("R$ 45,68");
  });
  it("traduz os erros da Meta", () => {
    expect(erroDaMeta({ error: { code: 190, message: "x" } })).toMatch(/Token inválido/);
    expect(erroDaMeta({ error: { code: 132001 } })).toMatch(/modelo/);
    expect(erroDaMeta({ error: { code: 999 } })).toBe("A Meta recusou o envio (código 999).");
    expect(erroDaMeta(null)).toMatch(/não respondeu/);
  });
});

describe("cifra", () => {
  it("cifra e decifra com o mesmo segredo, e não abre com outro", () => {
    const c = cifrar("EAAG-token-secreto", "segredo-a");
    expect(c).not.toContain("token");
    expect(decifrar(c, "segredo-a")).toBe("EAAG-token-secreto");
    expect(() => decifrar(c, "segredo-b")).toThrow();
    expect(cifrar("x", "segredo-a")).not.toBe(cifrar("x", "segredo-a")); // IV aleatório
  });
});
