/** Erro com status HTTP: a API devolve a mensagem ao front como {erro}. */
export class RamoError extends Error {
  readonly httpStatus: number;

  constructor(message: string, httpStatus: number) {
    super(message);
    this.name = new.target.name;
    this.httpStatus = httpStatus;
  }
}

/** Parâmetro de entrada fora do formato esperado (vira 400). */
export class InvalidParamError extends RamoError {
  constructor(param: string, received: unknown, expected: string) {
    super(`parâmetro "${param}" inválido: ${JSON.stringify(received)}; esperado ${expected}`, 400);
  }
}

/** O git terminou com erro; a saída dele vai junto porque é o que explica o problema (conflito, rejeição...). */
export class GitCommandError extends RamoError {
  readonly exitCode: number | null;

  constructor(args: readonly string[], exitCode: number | null, output: string) {
    super(`git ${args.join(" ")} falhou (código ${exitCode}): ${output.trim() || "sem saída"}`, 409);
    this.exitCode = exitCode;
  }
}

/** Repositório que não está na lista do app (só operamos em repos abertos explicitamente). */
export class UnknownRepoError extends RamoError {
  constructor(path: string) {
    super(`repositório não aberto no Ramo: ${JSON.stringify(path)}; abra-o antes pela tela inicial`, 404);
  }
}
