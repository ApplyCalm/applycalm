import { PORTUGUESE } from "../../../src/guard/languages/portuguese.ts";
import { testLanguage } from "./cases.ts";

testLanguage(PORTUGUESE, {
  personal: [
    "date of birth: Data de nascimento | Sua data de nascimento (dd/mm/aaaa) | Data nascimento | Dia de nascimento | Nascido em | Nascida em | Quando você nasceu? | Data < Nascimento",
    "year or month of birth: Ano de nascimento | Mês de nascimento",
    "password: Senha | Repita a senha | Palavra-passe | Palavras-passe | Palavra-chave | Código secreto | Pergunta de segurança",
    "code sent to the person: Código de verificação | Código de confirmação | Código de segurança | Código de acesso | Código de utilização única",
    "Brazil's numbers: CPF | Digite seu CPF | C.P.F. | Cadastro de Pessoas Físicas | RG | Rg | Número do RG | Registro Geral | PIS | PASEP | NIS | Título de eleitor | CTPS",
    "Portugal's identity number: Cartão de Cidadão | Número do Cartão do Cidadão | Bilhete de identidade | BI",
    "identity number: Número de identificação | Documento de identidade | Número do documento | Número de documento",
    "tax or social security number: NIF | Número de contribuinte | Contribuinte | Número de identificação fiscal | Número da Segurança Social | NISS",
    "bank account: Conta bancária | Conta corrente | Conta poupança | Número da conta | Dados bancários | Titular da conta | Nome do banco | Agência bancária | NIB | Chave Pix | Banco",
    "bank card: Cartão de crédito | Cartão de débito | Cartão bancário | Número do cartão | Titular do cartão",
    "passport number: Número do passaporte | Nro. do passaporte | Passaporte nº | Núm. do passaporte | Número < Passaporte",
    "driving licence number: Número da carteira de motorista | Número da carteira de habilitação | Número da CNH | Número da carta de condução",
    "ID card or residence number: Número da carteira de identidade | Número da carteira de trabalho | Número da autorização de residência | Número do título de residência | Número do documento de viagem",
    "cards: Cartões de crédito | Cartões de débito",
    "document that proves who a person is: Número < Comprovante de identidade | Número < Documento de identidade | Número < Documento de identificação | Número < Comprovativo de identidade | Número < Prova de identidade",
  ],
  ordinary: [
    "name: Nome | Sobrenome | Apelido | Nome completo",
    "contact: E-mail | Número de telefone | Telemóvel | Endereço | Código postal | CEP | Cidade",
    "place of birth and nationality: Local de nascimento | Naturalidade | Nacionalidade",
    "work: Pretensão salarial | Data de início | Aviso prévio | Anos de experiência | Carta de apresentação | Número de referência",
    "a licence held: Você tem carteira de motorista? | Tem autorização de trabalho? | Tem carta de condução?",
  ],
  steps: [
    "next: Próximo | Próxima | Próxima etapa | Seguinte | Passo seguinte | Continuar | Continue | Avançar | Prosseguir | Ir para o próximo passo | Ir para a próxima etapa",
    "save and go on: Salvar e continuar | Guardar e continuar | Gravar e avançar",
    "add: Adicionar experiência | Adicione um idioma | Acrescentar formação",
    "to a step or a page: Continuar para o passo 2 de 3 | Próxima página | Próxima seção | Próxima secção",
    "add a part: Adicionar um emprego | Adicionar outra formação | Adicionar uma competência | Adicionar nova experiência",
  ],
  sends: [
    "send the application: Enviar | Enviar candidatura | Envie sua candidatura | Submeter | Candidatar | Candidatar-me | Candidate-se",
    "finish: Concluir | Finalizar | Terminar",
  ],
  uploads: [
    "send a file: Enviar arquivo | Enviar currículo | Envie seu currículo | Envie sua carta",
    "hand in a file: Submeter CV | Submeta o seu currículo",
  ],
  persons: [
    "sign in or register: Entrar | Iniciar sessão | Fazer login e continuar | Cadastrar | Cadastre-se | Registar | Adicionar conta | Continuar com LinkedIn | Continuar sem conta | Continuar como convidado",
    "confirm or agree: Confirmar e continuar | Continuar, aceito | Aceitar e continuar | Concordo e continuar | Concordar e continuar | Continuar, autorizo",
    "pay: Continuar para pagamento | Pagar | Comprar | Encomendar | Adicionar ao carrinho",
    "a file: Adicionar arquivo | Adicionar ficheiro | Adicionar documento | Adicionar anexo | Anexar | Adicionar foto | Adicionar imagem | Adicionar imagens | Adicionar CV | Adicionar currículo",
    "keep the posting: Adicionar aos favoritos",
    "go on with the application: Continuar para envio | Continuar candidatura | Continuar para o formulário | Continuar inscrição | Continuar para submissão | Avançar para a conclusão",
  ],
});
