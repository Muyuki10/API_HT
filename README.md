# 💊 HealthyTube — Backend & Banco de Dados (API REST)

> **📌 Nota aos Visitantes:** Este repositório contém **exclusivamente a camada de Backend e a modelagem de Banco de Dados** desenvolvida por mim dentro de um projeto multidisciplinar em equipe. O frontend mobile/web e a integração com o hardware IoT foram desenvolvidos por outros integrantes e permanecem no repositório privado da equipe. Por não estar conectado ao servidor de produção, ao hardware ou ao banco em nuvem nesta vitrine, o objetivo deste repositório é demonstrar a **arquitetura do código, estruturação das rotas, regras de negócio e modelagem relacional**.

---

## 🎯 Sobre o Projeto

O **HealthyTube** é um dispenser automático de medicamentos controlado por aplicativo, projetado para garantir que pacientes tomem seus remédios nos horários corretos e oferecer tranquilidade e supervisão para famílias e cuidadores de pessoas que precisam de acompanhamento próximo — como **idosos e crianças**.

### 🧩 Minhas Responsabilidades no Projeto
Atuei como responsável pela engenharia de dados e desenvolvimento completo da API:
* **Modelagem de Dados:** Estruturação do banco relacional para gerenciar usuários, responsáveis/cuidadores, pacientes, medicamentos, horários programados e histórico de doses dispensadas.
* **Construção do Banco de Dados:** Criação das tabelas, relacionamentos, chaves primárias/estrangeiras e regras de integridade no **PostgreSQL**.
* **Desenvolvimento da API REST:** Implementação completa dos endpoints, tratamento de requisições, regras de negócio e integração com o banco utilizando **Node.js** e **Express**.

---

## 🛠️ Tecnologias Utilizadas

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)

---

## 🏗️ Arquitetura & Fluxo do Sistema

A API atua como a ponte central entre o aplicativo dos familiares/pacientes e o dispenser físico:

```text
[ Aplicativo (Familiares / Pacientes) ]
                 │
                 ▼  (Requisições HTTP / JSON)
      [ API REST — Node.js + Express ]  ◄── Código deste repositório
                 │
                 ▼  (Queries SQL / Persistência)
       [ Banco de Dados PostgreSQL ]    ◄── Modelagem deste repositório
```

## Modelagem de Dados

<img width="1482" height="910" alt="image" src="https://github.com/user-attachments/assets/ad7caa22-0033-48e6-82be-9cfe39da4d37" />


---
## 📂 Estrutura de Pastas
API_HT/
├── src/                  # Código-fonte principal da aplicação
│   ├── config/           # Configurações de conexão com o banco de dados
│   ├── controllers/      # Lógica de negócio e tratamento das requisições
│   ├── routes/           # Definição dos endpoints da API Express
│   └── ...               # Middlewares e utilitários
├── .env.example          # Modelo das variáveis de ambiente necessárias
├── .gitignore            # Arquivos e pastas ignorados no versionamento
└── package.json          # Dependências e scripts do projeto Node.js

---
## 🛣️ Endpoints da API

Abaixo está o mapeamento completo das rotas REST desenvolvidas, organizadas por domínio funcional:

### 🔐 Autenticação (`/auth`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `POST` | `/auth/register` | Cadastra um novo usuário (`paciente` ou `responsavel`) e gera token JWT | Não |
| `POST` | `/auth/login` | Autentica usuário via CPF ou e-mail e retorna token JWT | Não |
| `GET` | `/auth/me` | Retorna os dados do usuário logado e seus vínculos familiares | Sim |

### 👥 Usuários & Vínculos Familiares (`/usuarios`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `GET` | `/usuarios/:id` | Busca dados de um usuário (próprio ou dependente vinculado) | Sim |
| `PATCH` | `/usuarios/:id` | Atualiza perfil, telefone ou senha do usuário (com permissão) | Sim |
| `GET` | `/usuarios/:id/dependentes` | Lista todos os dependentes vinculados ao responsável | Sim |
| `GET` | `/usuarios/:id/responsaveis` | Lista todos os responsáveis vinculados ao paciente | Sim |
| `PATCH` | `/usuarios/:id/dependentes/:dependente_id` | Atualiza permissões (`pode_editar_horarios`) ou nível do vínculo | Sim |
| `DELETE` | `/usuarios/:id/dependentes/:dependente_id` | Remove o vínculo de cuidado entre responsável e dependente | Sim |

### ✉️ Convites de Vínculo (`/convites`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `POST` | `/convites` | Gera código de 6 dígitos (expira em 24h) para vincular responsável/paciente | Sim |
| `GET` | `/convites/pendentes` | Lista convites ativos gerados pelo usuário | Sim |
| `GET` | `/convites/:codigo` | Consulta informações públicas de um convite antes de aceitar | Não |
| `POST` | `/convites/:codigo/aceitar` | Valida o código e cria o vínculo na tabela `responsaveis_dependentes` | Sim |
| `DELETE` | `/convites/:codigo` | Cancela um convite pendente gerado pelo usuário | Sim |

### 📦 Dispensers IoT (`/dispensers`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `POST` | `/dispensers/vincular` | Pareia um dispenser físico (ESP32) ao paciente via `codigo_qr` | Sim |
| `GET` | `/dispensers/usuario/:usuario_id` | Lista todos os dispensers vinculados ao paciente | Sim |
| `GET` | `/dispensers/:id` | Retorna detalhes do dispenser, compartimentos ocupados e status | Sim |
| `PATCH` | `/dispensers/:id` | Atualiza o nome identificador do aparelho | Sim |
| `DELETE` | `/dispensers/:id` | Desvincula o dispenser do usuário | Sim |
| `POST` | `/dispensers/:codigo_qr/ping` | Endpoint IoT para o ESP32 reportar bateria, status online e gerar alerta | Não (ESP32) |

### 💊 Medicamentos, Agendamentos & Doses (`/medicamentos`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `POST` | `/medicamentos` | Cadastra medicamento em um compartimento livre (1 a 8) do dispenser | Sim |
| `GET` | `/medicamentos/dispenser/:dispenser_id` | Lista medicamentos, estoque e horários programados do dispenser | Sim |
| `PATCH` | `/medicamentos/:id` | Atualiza dados ou estoque do medicamento | Sim |
| `DELETE` | `/medicamentos/:id` | Remove o medicamento do compartimento | Sim |
| `POST` | `/medicamentos/:id/agendamentos` | Cria horário programado e dias da semana para liberação automática | Sim |
| `PATCH` | `/medicamentos/agendamentos/:agendamento_id` | Ativa, desativa ou edita um horário programado | Sim |
| `DELETE` | `/medicamentos/agendamentos/:agendamento_id` | Remove um agendamento | Sim |
| `POST` | `/medicamentos/doses/dispensar` | Registra disparo de dose, abate estoque e alerta se estiver baixo | Sim / IoT |
| `PATCH` | `/medicamentos/doses/:dose_id/confirmar` | Atualiza status da dose (`tomado`, `nao_tomado` ou `atrasado`) | Sim |
| `GET` | `/medicamentos/doses/historico/:usuario_id` | Consulta histórico completo de administração de doses do paciente | Sim |
| `GET` | `/medicamentos/esp32/:codigo_qr/agenda` | Endpoint IoT que entrega ao ESP32 a grade completa de horários e compartimentos | Não (ESP32) |

### 🔔 Notificações (`/notificacoes`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `GET` | `/notificacoes` | Lista alertas do usuário (com filtro opcional `?apenas_nao_lidas=true`) | Sim |
| `PATCH` | `/notificacoes/:id/lida` | Marca uma notificação específica como lida | Sim |
| `PATCH` | `/notificacoes/marcar-todas-lidas` | Marca todas as notificações pendentes do usuário como lidas | Sim |
| `DELETE` | `/notificacoes/:id` | Exclui uma notificação | Sim |

### 🛠️ Manutenção & Migração (`/migracao`)
| Método | Rota | Descrição | Auth |
| :--- | :--- | :--- | :---: |
| `POST` | `/migracao/executar` | Rota administrativa protegida por chave secreta para aplicar ajustes de schema no banco | Secret Key |

---

## 👨‍💻 Autor
Desenvolvido por Murilo — Responsável pelo Backend e Banco de Dados do HealthyTube.
