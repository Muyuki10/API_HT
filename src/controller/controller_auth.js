
const modelAuth = require('../model/model_auth');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

module.exports = {
  // cadastro inicial de paciente ou usuário geral
  async cadastro_inicial(req, res) {
    try {
      const {
        nome,
        cpf,
        email,
        senha,
        telefone
      } = req.body;

      if (!nome || !cpf || !email || !senha) {
        return res.status(400).json({
          sucesso: false,
          message: 'Os campos nome, cpf, email e senha são obrigatórios.'
        });
      }

      // por segurança, o cadastro público não permite
      // escolher livremente o tipo de usuário.
      const novoUsuario = await modelAuth.criarUsuario({
        nome,
        cpf,
        email,
        senha,
        telefone,
        tipo_usuario: 'paciente'
      });

      return res.status(201).json({
        sucesso: true,
        message: 'Cadastro realizado com sucesso!',
        usuario: novoUsuario
      });
    } catch (error) {
      console.error('Erro no cadastro inicial:', error);

      if (error.code === '23505') {
        return res.status(409).json({
          sucesso: false,
          message: 'CPF ou e-mail já cadastrado.'
        });
      }

      return res.status(500).json({
        sucesso: false,
        message: 'Erro ao realizar cadastro.'
      });
    }
  },

  // cadastro de responsável
  async cadastro_responsavel(req, res) {
    try {
      const {
        nome,
        cpf,
        email,
        senha,
        telefone
      } = req.body;

      if (!nome || !cpf || !email || !senha) {
        return res.status(400).json({
          sucesso: false,
          message: 'Os campos nome, cpf, email e senha são obrigatórios.'
        });
      }

      const responsavel = await modelAuth.criarUsuario({
        nome,
        cpf,
        email,
        senha,
        telefone,
        tipo_usuario: 'responsavel'
      });

      // o vínculo será criado posteriormente pelo sistema
      // de convites. Não vinculamos por um ID arbitrário.
      return res.status(201).json({
        sucesso: true,
        message: 'Responsável cadastrado com sucesso!',
        responsavel
      });
    } catch (error) {
      console.error('Erro no cadastro do responsável:', error);

      if (error.code === '23505') {
        return res.status(409).json({
          sucesso: false,
          message: 'CPF ou e-mail já cadastrado.'
        });
      }

      return res.status(500).json({
        sucesso: false,
        message: 'Erro ao cadastrar responsável.'
      });
    }
  },

  // login e geração do JWT
  
async login(req, res) {
  try {
    const { email, senha } = req.body;

    if (!email || !senha) {
      return res.status(400).json({
        sucesso: false,
        message: 'Informe o e-mail e a senha.'
      });
    }

    const usuario = await modelAuth.buscarPorEmail(
      email.trim().toLowerCase()
    );

    if (!usuario) {
      return res.status(401).json({
        sucesso: false,
        message: 'E-mail ou senha incorretos.'
      });
    }

    const senhaCorreta = await bcrypt.compare(
      senha,
      usuario.senha_hash
    );

    if (!senhaCorreta) {
      return res.status(401).json({
        sucesso: false,
        message: 'E-mail ou senha incorretos.'
      });
    }

    const segredo = process.env.JWT_SECRET;

    if (!segredo) {
      console.error('JWT_SECRET não configurado.');

      return res.status(500).json({
        sucesso: false,
        message: 'Erro na configuração de autenticação.'
      });
    }

    const token = jwt.sign(
      {
        id: usuario.id,
        tipo_usuario: usuario.tipo_usuario
      },
      segredo,
      {
        expiresIn: '7d'
      }
    );

    return res.status(200).json({
      sucesso: true,
      message: 'Login realizado com sucesso!',
      token,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        tipo_usuario: usuario.tipo_usuario
      }
    });

  } catch (erro) {
    console.error('Erro no login:', erro);

    return res.status(500).json({
      sucesso: false,
      message: 'Erro interno ao realizar login.'
    });
  }
}
};
