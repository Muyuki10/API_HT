
const modelNotificacoes = require('../model/model_notificacoes');
const db = require('../../db/db');

const TIPOS_RESPONSAVEIS = ['responsavel', 'ambos'];

// verifica se o usuário autenticado pode acessar o próprio
// usuário ou um dependente vinculado.
async function verificarAcessoUsuario(req, res, usuarioId) {
  const logadoId = Number(req.usuario?.id);
  const alvoId = Number(usuarioId);

  if (
    !Number.isInteger(logadoId) ||
    logadoId <= 0 ||
    !Number.isInteger(alvoId) ||
    alvoId <= 0
  ) {
    res.status(400).json({
      sucesso: false,
      mensagem: 'ID de usuário inválido.'
    });
    return false;
  }

  if (logadoId === alvoId) {
    return true;
  }

  if (!TIPOS_RESPONSAVEIS.includes(req.usuario?.tipo_usuario)) {
    res.status(403).json({
      sucesso: false,
      mensagem: 'Você não tem permissão para acessar este usuário.'
    });
    return false;
  }

  const resultado = await db.query(
    `SELECT responsavel_id
     FROM responsaveis_dependentes
     WHERE responsavel_id = $1
       AND dependente_id = $2
     LIMIT 1;`,
    [logadoId, alvoId]
  );

  if (resultado.rows.length === 0) {
    res.status(403).json({
      sucesso: false,
      mensagem: 'Não existe vínculo autorizado com este usuário.'
    });
    return false;
  }

  return true;
}

module.exports = {
  // a criação automática de notificações não é disponibilizada
  // por esta rota do aplicativo.
  async criar(req, res) {
    return res.status(403).json({
      sucesso: false,
      mensagem: 'A criação de notificações não está disponível por esta rota.'
    });
  },

  async listarPorUsuario(req, res) {
    try {
      const usuarioId = Number(req.params.usuario_id);

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuarioId
      );

      if (!autorizado) return;

      const notificacoes =
        await modelNotificacoes.listarPorUsuario(usuarioId);

      return res.status(200).json({
        sucesso: true,
        notificacoes
      });
    } catch (erro) {
      console.error('Erro ao listar notificações:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao consultar as notificações.'
      });
    }
  },

  async marcarComoLida(req, res) {
    try {
      const id = Number(req.params.id);
      const usuarioId = Number(req.body.usuario_id);

      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID de notificação inválido.'
        });
      }

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuarioId
      );

      if (!autorizado) return;

      const notificacao =
        await modelNotificacoes.marcarComoLida(id, usuarioId);

      if (!notificacao) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Notificação não encontrada para este usuário.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Notificação marcada como lida.',
        notificacao
      });
    } catch (erro) {
      console.error('Erro ao marcar notificação como lida:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao atualizar a notificação.'
      });
    }
  },

  async registrarTokenPush(req, res) {
    try {
      // o ID é obtido do token JWT, nunca do corpo da requisição.
      const usuarioId = Number(req.usuario?.id);
      const token = req.body?.expo_push_token;

      if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0 ||
        typeof token !== 'string' ||
        !token.trim()
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'Informe um expo_push_token válido.'
        });
      }

      const usuario = await modelNotificacoes.registrarTokenPush(
        usuarioId,
        token.trim()
      );

      if (!usuario) {
        return res.status(404).json({
          sucesso: false,
          mensagem: 'Usuário não encontrado.'
        });
      }

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Token push registrado.'
      });
    } catch (erro) {
      console.error('Erro ao registrar token push:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao registrar o token push.'
      });
    }
  },

  async apagarHistorico(req, res) {
    try {
      const usuarioId = Number(req.params.usuario_id);
      const logadoId = Number(req.usuario?.id);

      if (
        !Number.isInteger(usuarioId) ||
        usuarioId <= 0 ||
        !Number.isInteger(logadoId) ||
        logadoId <= 0
      ) {
        return res.status(400).json({
          sucesso: false,
          mensagem: 'ID de usuário inválido.'
        });
      }

      // não permitir que um responsável apague o histórico
      // do dependente. O usuário só pode apagar o próprio histórico.
      if (logadoId !== usuarioId) {
        return res.status(403).json({
          sucesso: false,
          mensagem: 'Você só pode apagar o seu próprio histórico.'
        });
      }

      const resultado =
        await modelNotificacoes.apagarHistoricoPorUsuario(usuarioId);

      return res.status(200).json({
        sucesso: true,
        mensagem: 'Histórico apagado com sucesso.',
        ...resultado
      });
    } catch (erro) {
      console.error('Erro ao apagar histórico:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao apagar o histórico.'
      });
    }
  },

  async listarOcorrenciasPorUsuario(req, res) {
    try {
      const usuarioId = Number(req.params.usuario_id);

      const autorizado = await verificarAcessoUsuario(
        req,
        res,
        usuarioId
      );

      if (!autorizado) return;

      const ocorrencias =
        await modelNotificacoes.listarOcorrenciasPorUsuario(usuarioId);

      return res.status(200).json({
        sucesso: true,
        ocorrencias
      });
    } catch (erro) {
      console.error('Erro ao listar ocorrências:', erro);

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro ao consultar as ocorrências.'
      });
    }
  }
};
