
const jwt = require('jsonwebtoken');

function autenticar(req, res, next) {
  const cabecalho = req.headers.authorization;

  if (!cabecalho || !cabecalho.startsWith('Bearer ')) {
    return res.status(401).json({
      sucesso: false,
      mensagem: 'Autenticação necessária.'
    });
  }

  const token = cabecalho.slice(7);

  try {
    const segredo = process.env.JWT_SECRET;

    if (!segredo) {
      console.error('JWT_SECRET não configurado.');

      return res.status(500).json({
        sucesso: false,
        mensagem: 'Erro na configuração de autenticação.'
      });
    }

    const dados = jwt.verify(token, segredo);

    req.usuario = {
      id: dados.id,
      tipo_usuario: dados.tipo_usuario
    };

    return next();
  } catch (erro) {
    return res.status(401).json({
      sucesso: false,
      mensagem: 'Token inválido ou expirado.'
    });
  }
}

module.exports = autenticar;
