import { test } from "node:test";
import assert from "node:assert/strict";
import { cnpjValido, cpfValido, formatarChavePix, normalizarChavePix, parseReais } from "./regras.ts";

test("PIX · CPF e CNPJ conferem os dígitos verificadores (igual ao banco)", () => {
  assert.equal(cpfValido("529.982.247-25"), true);
  assert.equal(cpfValido("529.982.247-24"), false);
  assert.equal(cpfValido("111.111.111-11"), false);
  assert.equal(cnpjValido("11.222.333/0001-81"), true);
  assert.equal(cnpjValido("11.222.333/0001-80"), false);
  assert.equal(cnpjValido("00.000.000/0000-00"), false);
});

test("PIX · cada tipo de chave vira o mesmo formato que o banco grava", () => {
  assert.equal(normalizarChavePix("cpf", " 529.982.247-25 "), "52998224725");
  assert.equal(normalizarChavePix("cnpj", "11.222.333/0001-81"), "11222333000181");
  assert.equal(normalizarChavePix("email", " Nome@Exemplo.com "), "nome@exemplo.com");
  assert.equal(normalizarChavePix("email", "sem-arroba"), null);
  assert.equal(normalizarChavePix("telefone", "(11) 98765-4321"), "+5511987654321");
  assert.equal(normalizarChavePix("telefone", "11 3333-4444"), "+551133334444");
  assert.equal(normalizarChavePix("telefone", "123"), null);
  assert.equal(normalizarChavePix("aleatoria", "123E4567-E89B-12D3-A456-426614174000"), "123e4567-e89b-12d3-a456-426614174000");
  assert.equal(normalizarChavePix("aleatoria", "nao-e-uuid"), null);
  assert.equal(normalizarChavePix("cnpj", "529.982.247-25"), null); // CPF no campo de CNPJ
});

test("PIX · chave formatada para leitura", () => {
  assert.equal(formatarChavePix("cpf", "52998224725"), "529.982.247-25");
  assert.equal(formatarChavePix("cnpj", "11222333000181"), "11.222.333/0001-81");
  assert.equal(formatarChavePix("telefone", "+5511987654321"), "+55 (11) 98765-4321");
  assert.equal(formatarChavePix("email", "a@b.co"), "a@b.co");
});

test("VALOR · reais digitados viram centavos inteiros (sem erro de arredondamento)", () => {
  assert.equal(parseReais("20"), 2000);
  assert.equal(parseReais("20,00"), 2000);
  assert.equal(parseReais("20,5"), 2050);
  assert.equal(parseReais("R$ 1.234,56"), 123456);
  assert.equal(parseReais("1.234"), 123400);
  assert.equal(parseReais("19.99"), 1999);
  assert.equal(parseReais("0,01"), 1);
  assert.equal(parseReais("-5"), null);
  assert.equal(parseReais("1,999"), null);
  assert.equal(parseReais("abc"), null);
  assert.equal(parseReais(""), null);
  assert.equal(parseReais("99999999"), null); // acima de R$ 1 milhão
});
