/** Resposta padrão das ações do servidor que só confirmam ou recusam algo. */
export type AcaoState = {
  ok?: boolean;
  message?: string;
  /** muda a cada envio (para a tela reagir mesmo com a mesma mensagem) */
  tentativa?: number;
};
