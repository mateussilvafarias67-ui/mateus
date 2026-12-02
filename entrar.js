const config = window.EDUCONNECT_SUPABASE_CONFIG || {};
const statusText = document.getElementById('status');
let client = null;
let mode = 'login';

function setStatus(message, isError) {
  statusText.textContent = message;
  statusText.classList.toggle('error', Boolean(isError));
}

function getAuthErrorMessage(error) {
  if (error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message || '')) {
    return 'Confirme seu e-mail pelo link enviado antes de entrar. Verifique também a caixa de spam.';
  }
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message || '')) {
    return 'E-mail ou senha inválidos, ou e-mail ainda não confirmado. Abra o link de confirmação enviado; se já confirmou, use “Esqueci minha senha”.';
  }
  return error.message || 'erro de conexão.';
}

if (!config.url || !config.anonKey) {
  setStatus('O acesso será habilitado após configurar o Supabase em supabase-config.js.', true);
} else if (!window.supabase) {
  setStatus('O serviço de autenticação não carregou. Verifique a internet e recarregue.', true);
} else {
  try {
    const projectUrl = new URL(config.url);
    if (projectUrl.protocol !== 'https:' || projectUrl.username || projectUrl.password || projectUrl.pathname !== '/' || projectUrl.search || projectUrl.hash) {
      throw new Error('URL HTTPS inválida.');
    }
    client = window.supabase.createClient(projectUrl.origin, config.anonKey.trim());
  } catch {
    setStatus('Configuração inválida em supabase-config.js. Use a Project URL HTTPS e a chave pública do Supabase.', true);
  }
}

function setRecoveryMode() {
  mode = 'recovery';
  document.getElementById('formTitle').textContent = 'Criar nova senha';
  document.getElementById('formDescription').textContent = 'Escolha uma senha segura com pelo menos 8 caracteres.';
  document.getElementById('passwordLabel').textContent = 'Nova senha';
  const password = document.getElementById('password');
  password.value = '';
  password.minLength = 8;
  password.autocomplete = 'new-password';
  password.placeholder = 'Mínimo de 8 caracteres';
  document.getElementById('forgotButton').hidden = true;
  document.getElementById('submitButton').textContent = 'Salvar nova senha';
  setStatus('Digite sua nova senha.');
  password.focus();
}

document.getElementById('loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  if (!client) {
    if (!statusText.textContent) setStatus('Supabase não está configurado.', true);
    return;
  }
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const submit = document.getElementById('submitButton');
  submit.disabled = true;
  setStatus('Verificando seus dados…');
  try {
    if (mode === 'recovery') {
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      mode = 'login';
      document.getElementById('formTitle').textContent = 'Entrar no EduConnect';
      document.getElementById('formDescription').textContent = 'Use o e-mail e a senha cadastrados pela sua instituição.';
      document.getElementById('passwordLabel').textContent = 'Senha';
      document.getElementById('password').minLength = 1;
      document.getElementById('password').autocomplete = 'current-password';
      document.getElementById('password').placeholder = 'Digite sua senha';
      document.getElementById('forgotButton').hidden = false;
      document.getElementById('submitButton').textContent = 'Entrar na minha conta';
      setStatus('Senha atualizada. Você já pode entrar.');
      return;
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    const { data: memberships, error: membershipError } = await client.from('tenant_users')
      .select('tenant_id,role')
      .eq('user_id', data.user.id)
      .eq('ativo', true)
      .limit(1);
    if (membershipError) throw membershipError;
    setStatus(memberships.length
      ? 'Acesso confirmado. Perfil ' + memberships[0].role + ' vinculado; os módulos escolares serão exibidos quando estiverem disponíveis.'
      : 'Login concluído, mas sua escola ainda precisa vincular seu perfil para liberar os dados escolares.');
  } catch (error) {
    setStatus('Não foi possível entrar: ' + getAuthErrorMessage(error), true);
  } finally {
    submit.disabled = false;
  }
});

document.getElementById('forgotButton').addEventListener('click', async () => {
  if (!client) {
    setStatus('Configure o Supabase para habilitar a recuperação de senha.', true);
    return;
  }
  const email = document.getElementById('email').value.trim();
  if (!email) {
    setStatus('Informe seu e-mail para receber o link de recuperação.', true);
    document.getElementById('email').focus();
    return;
  }
  try {
    const redirectTo = window.location.href.split('#')[0];
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
    setStatus('Se a conta existir, você receberá um e-mail para redefinir a senha.');
  } catch (error) {
    setStatus('Não foi possível solicitar a recuperação: ' + (error.message || 'erro de conexão.'), true);
  }
});

if (client) {
  client.auth.getSession().then(({ data, error }) => {
    if (error) throw error;
    if (data.session) setStatus('Você já está autenticado. Se necessário, confirme seu vínculo com a instituição.');
  }).catch(error => setStatus('Não foi possível verificar a sessão: ' + (error.message || 'erro de conexão.'), true));
  client.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') setRecoveryMode();
  });
}

const qrUrl = new URL('./entrar.html', window.location.href).href;
const qrHint = document.getElementById('qrHint');
document.getElementById('qrUrl').textContent = qrUrl;
if (window.QRCode) {
  new QRCode(document.getElementById('qrCode'), {
    text: qrUrl,
    width: 192,
    height: 192,
    colorDark: '#07132f',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.M
  });
  qrHint.textContent = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? 'QR local: “localhost” só abre neste computador. Para outro celular, publique em HTTPS.'
    : 'Escaneie com outro dispositivo para abrir a tela de entrada.';
} else {
  document.getElementById('qrCode').hidden = true;
  qrHint.textContent = 'O gerador do QR não carregou. Use o botão Instalar app neste dispositivo.';
}

let deferredInstallPrompt = null;
const installButton = document.getElementById('installAppButton');
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
});
installButton.addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      setStatus(choice.outcome === 'accepted' ? 'EduConnect instalado no dispositivo.' : 'Instalação cancelada.');
      deferredInstallPrompt = null;
    } catch (error) {
      setStatus('Não foi possível iniciar a instalação: ' + error.message, true);
    }
  } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    setStatus('No Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.');
  } else if (location.protocol === 'file:') {
    setStatus('Para instalar, abra o EduConnect por HTTPS ou em localhost.', true);
  } else {
    setStatus('Abra o menu do navegador e escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.');
  }
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./service-worker.js')
    .catch(error => setStatus('Não foi possível ativar o modo offline: ' + error.message, true));
}
