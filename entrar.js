const config = window.EDUCONNECT_SUPABASE_CONFIG || {};
const statusText = document.getElementById('status');
const emailField = document.getElementById('emailField');
const passwordField = document.getElementById('passwordField');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const submitButton = document.getElementById('submitButton');
const socialOptions = document.getElementById('socialOptions');
const socialDivider = document.getElementById('socialDivider');
let client = null;
let mode = 'login';

function setStatus(message, isError) {
  statusText.textContent = message;
  statusText.classList.toggle('error', Boolean(isError));
}

function getAuthErrorMessage(error) {
  if (error.code === 'email_not_confirmed' || /email not confirmed/i.test(error.message || '')) {
    return 'O Supabase ainda exige confirmação de e-mail. Desative “Confirm email” em Authentication > Providers > Email.';
  }
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message || '')) {
    return 'E-mail ou senha inválidos. Se esqueceu a senha, use “Esqueci minha senha”.';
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
  emailField.hidden = false;
  emailInput.required = true;
  passwordField.hidden = false;
  passwordInput.required = true;
  socialOptions.hidden = true;
  socialDivider.hidden = true;
  document.getElementById('formTitle').textContent = 'Criar nova senha';
  document.getElementById('formDescription').textContent = 'Escolha uma senha segura com pelo menos 8 caracteres.';
  document.getElementById('passwordLabel').textContent = 'Nova senha';
  passwordInput.value = '';
  passwordInput.minLength = 8;
  passwordInput.autocomplete = 'new-password';
  passwordInput.placeholder = 'Mínimo de 8 caracteres';
  document.getElementById('forgotButton').hidden = true;
  submitButton.textContent = 'Salvar nova senha';
  setStatus('Digite sua nova senha.');
  passwordInput.focus();
}

function setEmailMode() {
  mode = 'login';
  emailField.hidden = false;
  emailInput.required = true;
  passwordField.hidden = false;
  passwordInput.required = true;
  passwordInput.minLength = 1;
  passwordInput.autocomplete = 'current-password';
  passwordInput.placeholder = 'Digite sua senha';
  document.getElementById('passwordLabel').textContent = 'Senha';
  document.getElementById('forgotActions').hidden = false;
  document.getElementById('forgotButton').hidden = false;
  socialOptions.hidden = false;
  socialDivider.hidden = false;
  submitButton.textContent = 'Entrar na minha conta';
  document.getElementById('formTitle').textContent = 'Entrar no EduConnect';
  document.getElementById('formDescription').textContent = 'Entre com Google, Apple ou e-mail.';
}

async function showMembershipStatus(userId) {
  const { data: memberships, error } = await client.from('tenant_users')
    .select('tenant_id,role')
    .eq('user_id', userId)
    .eq('ativo', true);
  if (error) {
    setStatus('Login concluído, mas não foi possível verificar seu vínculo escolar. Execute educonnect_schema.sql no SQL Editor do Supabase.', true);
    return;
  }
  if (memberships.some(membership => membership.role === 'ALUNO')) {
    window.location.replace('./painel-aluno.html');
    return;
  }
  setStatus(memberships.length
    ? 'Acesso confirmado. Perfil ' + memberships[0].role + ' vinculado; os módulos escolares serão exibidos quando estiverem disponíveis.'
    : 'Login concluído, mas sua escola ainda precisa vincular seu perfil para liberar os dados escolares.');
}

async function isAuthProviderEnabled(provider) {
  const projectUrl = new URL(config.url);
  const response = await fetch(new URL('/auth/v1/settings', projectUrl.origin), {
    headers: { apikey: config.anonKey.trim() }
  });
  if (!response.ok) {
    throw new Error('Não foi possível verificar os provedores do Supabase (HTTP ' + response.status + ').');
  }
  const settings = await response.json();
  return Boolean(settings.external && settings.external[provider]);
}

async function signInWithProvider(provider) {
  if (!client) {
    setStatus('Configure o Supabase para habilitar o login social.', true);
    return;
  }
  try {
    const providerName = provider === 'google' ? 'Google' : 'Apple';
    if (!await isAuthProviderEnabled(provider)) {
      setStatus('O login com ' + providerName + ' está desativado no Supabase. Ative-o em Authentication > Providers e configure as credenciais OAuth.', true);
      return;
    }
    setStatus('Conectando com ' + providerName + '…');
    const redirectTo = new URL('./entrar.html', window.location.href).href;
    const { error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) throw error;
  } catch (error) {
    setStatus('Não foi possível entrar com ' + (provider === 'google' ? 'Google' : 'Apple') + ': ' + (error.message || 'erro de conexão.'), true);
  }
}

document.getElementById('loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  if (!form.reportValidity()) return;
  if (!client) {
    if (!statusText.textContent) setStatus('Supabase não está configurado.', true);
    return;
  }
  submitButton.disabled = true;
  setStatus('Verificando seus dados…');
  try {
    if (mode === 'recovery') {
      const { error } = await client.auth.updateUser({ password: passwordInput.value });
      if (error) throw error;
      setEmailMode();
      setStatus('Senha atualizada. Você já pode entrar.');
      return;
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: emailInput.value.trim(),
      password: passwordInput.value
    });
    if (error) throw error;
    await showMembershipStatus(data.user.id);
  } catch (error) {
    setStatus('Não foi possível entrar: ' + getAuthErrorMessage(error), true);
  } finally {
    submitButton.disabled = false;
  }
});

document.getElementById('googleSignIn').addEventListener('click', () => void signInWithProvider('google'));
document.getElementById('appleSignIn').addEventListener('click', () => void signInWithProvider('apple'));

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
    if (data.session) return showMembershipStatus(data.session.user.id);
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
function updateInstalledAppState() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  if (standalone) {
    installButton.textContent = 'App instalado';
    installButton.disabled = true;
  }
}
updateInstalledAppState();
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
  } else if (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    setStatus('No iPhone/iPad, abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”. Para instalar no celular, use o endereço publicado em HTTPS; localhost só funciona neste computador.');
  } else if (/Safari/i.test(navigator.userAgent) &&
    !/Chrome|Chromium|CriOS|Edg|FxiOS|OPiOS|Android/i.test(navigator.userAgent)) {
    setStatus('No Safari do Mac, escolha Arquivo > Adicionar ao Dock. O endereço localhost instala apenas neste computador.');
  } else if (location.protocol === 'file:') {
    setStatus('Para instalar, abra o EduConnect por HTTPS ou em localhost.', true);
  } else {
    setStatus('Abra o menu do navegador e escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.');
  }
});
window.addEventListener('appinstalled', () => {
  updateInstalledAppState();
  setStatus('EduConnect instalado no dispositivo.');
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./service-worker.js')
    .catch(error => setStatus('Não foi possível ativar o modo offline: ' + error.message, true));
}
