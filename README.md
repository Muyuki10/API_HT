# 💊 HealthyTube — Backend & Banco de Dados (API REST)

> **📌 Nota aos Recrutadores:** Este repositório contém **exclusivamente a camada de Backend e a modelagem de Banco de Dados** desenvolvida por mim dentro de um projeto multidisciplinar em equipe. O frontend mobile/web e a integração com o hardware IoT foram desenvolvidos por outros integrantes e permanecem no repositório privado da equipe. Por não estar conectado ao servidor de produção, ao hardware ou ao banco em nuvem nesta vitrine, o objetivo deste repositório é demonstrar a **arquitetura do código, estruturação das rotas, regras de negócio e modelagem relacional**.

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

---

## **modelagem de dados**
<img width="1482" height="910" alt="image" src="https://github.com/user-attachments/assets/ad7caa22-0033-48e6-82be-9cfe39da4d37" />
