const modal = document.getElementById('modal');
const form = document.getElementById('accessForm');
const formMessage = document.getElementById('formMsg');
const config = window.EDUCONNECT_SUPABASE_CONFIG || {};
const loginButton = document.getElementById('loginButton');
const registerButton = document.getElementById('registerButton');
let supabaseClient = null;
let supabaseSetupMessage = '';
let modalMode = 'login';
let modalOpener = null;
let hasSession = false;

if (!config.url || !config.anonKey) {
  supabaseSetupMessage = 'Supabase não configurado. Preencha a URL e a chave pública em supabase-config.js.';
} else if (!window.supabase) {
  supabaseSetupMessage = 'A biblioteca Supabase não carregou. Verifique a conexão com a internet e recarregue a página.';
} else {
  try {
    const projectUrl = new URL(config.url);
    if (projectUrl.protocol !== 'https:' || projectUrl.username || projectUrl.password || projectUrl.pathname !== '/' || projectUrl.search || projectUrl.hash) {
      throw new Error('A URL precisa ser a Project URL HTTPS do Supabase.');
    }
    supabaseClient = window.supabase.createClient(projectUrl.origin, config.anonKey.trim());
  } catch {
    supabaseSetupMessage = 'Configuração inválida em supabase-config.js. Use a Project URL HTTPS e a chave pública do Supabase.';
  }
}

function openModal(mode) {
  modalMode = mode;
  modalOpener = document.activeElement;
  form.reset();
  const isRegister = mode === 'register';
  const isReset = mode === 'reset';
  document.getElementById('nameField').hidden = false;
  document.getElementById('passwordField').hidden = false;
  document.getElementById('email').readOnly = false;
  document.getElementById('submitBtn').hidden = false;
  document.getElementById('submitBtn').disabled = false;
  document.getElementById('modalTitle').textContent = isRegister ? 'Crie sua conta' : isReset ? 'Defina sua nova senha' : 'Acesse sua conta';
  document.getElementById('modalDesc').textContent = isRegister
    ? 'Crie sua conta para solicitar acesso ao EduConnect.'
    : isReset ? 'Escolha uma senha nova para sua conta.' : 'Entre para continuar aprendendo e conectado.';
  document.getElementById('nameField').style.display = isRegister ? 'grid' : 'none';
  document.getElementById('fullName').required = isRegister;
  document.getElementById('password').required = true;
  document.getElementById('passwordLabel').textContent = isReset ? 'Nova senha' : 'Senha';
  document.getElementById('password').autocomplete = isRegister || isReset ? 'new-password' : 'current-password';
  document.getElementById('password').minLength = isRegister || isReset ? 8 : 1;
  document.getElementById('password').placeholder = isRegister || isReset ? 'Mínimo de 8 caracteres' : 'Sua senha';
  document.getElementById('submitBtn').textContent = isRegister ? 'Criar conta →' : isReset ? 'Salvar nova senha →' : 'Entrar →';
  document.getElementById('forgotPassword').hidden = mode !== 'login';
  formMessage.textContent = '';
  modal.classList.add('show');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => document.getElementById(mode === 'register' ? 'fullName' : 'email').focus(), 50);
}

function closeModal() {
  if (!modal.classList.contains('show')) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (modalOpener) modalOpener.focus();
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
}

function setAuthButton(session) {
  hasSession = Boolean(session);
  loginButton.textContent = hasSession ? 'Sair' : 'Entrar';
  registerButton.hidden = hasSession;
}

async function signOut() {
  if (!supabaseClient) {
    showToast('Configure o Supabase para habilitar a autenticação.');
    return;
  }
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    setAuthButton(null);
    showToast('Você saiu da sua conta.');
  } catch (error) {
    showToast('Não foi possível sair: ' + (error.message || 'erro de conexão.'));
  }
}

function authRedirectUrl() {
  return window.location.href.split('#')[0];
}

document.querySelectorAll('[data-modal]').forEach(button => {
  button.addEventListener('click', () => openModal(button.dataset.modal));
});

document.querySelectorAll('[data-toast]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    showToast(link.dataset.toast);
  });
});

loginButton.addEventListener('click', () => {
  if (hasSession) void signOut();
  else window.location.href = 'entrar.html';
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  if (!supabaseClient) {
    formMessage.textContent = supabaseSetupMessage || 'Supabase indisponível. Verifique a configuração e tente novamente.';
    return;
  }

  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  const submit = document.getElementById('submitBtn');
  submit.disabled = true;
  formMessage.textContent = 'Conectando com segurança…';

  try {
    if (modalMode === 'register') {
      const fullName = document.getElementById('fullName').value.trim();
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { nome_completo: fullName } }
      });
      if (error) throw error;
      if (data.session) {
        setAuthButton(data.session);
        formMessage.textContent = 'Conta criada e autenticada. Aguarde a escola vincular seu perfil antes de acessar os dados.';
      } else {
        formMessage.textContent = 'O cadastro foi criado, mas o Supabase ainda exige confirmação de e-mail. Desative “Confirm email” em Authentication > Providers > Email para permitir o acesso sem confirmação.';
      }
    } else if (modalMode === 'reset') {
      const { error } = await supabaseClient.auth.updateUser({ password });
      if (error) throw error;
      formMessage.textContent = 'Senha atualizada. Você já pode usar sua conta.';
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setAuthButton(data.session);
      const { data: memberships, error: membershipError } = await supabaseClient
        .from('tenant_users')
        .select('tenant_id,role')
        .eq('user_id', data.user.id)
        .eq('ativo', true);
      if (membershipError) {
        formMessage.textContent = 'Login concluído, mas não foi possível verificar seu vínculo escolar. Execute educonnect_schema.sql no SQL Editor do Supabase.';
        return;
      }
      if (memberships.some(membership => membership.role === 'ALUNO')) {
        window.location.replace('./painel-aluno.html');
        return;
      }
      formMessage.textContent = memberships.length
        ? 'Login concluído. Seu perfil ' + memberships[0].role + ' está vinculado à escola; os módulos acadêmicos ainda precisam ser implantados.'
        : 'Login concluído. Sua escola ainda precisa vincular seu perfil antes de liberar os dados escolares.';
    }
  } catch (error) {
    formMessage.textContent = 'Não foi possível concluir: ' + (error.message || 'erro de conexão.');
  } finally {
    submit.disabled = false;
  }
});

document.getElementById('forgotPassword').addEventListener('click', async () => {
  if (!supabaseClient) {
    formMessage.textContent = 'Configure o Supabase em supabase-config.js para habilitar recuperação de senha.';
    return;
  }
  const email = document.getElementById('email').value.trim();
  if (!email) {
    formMessage.textContent = 'Informe seu e-mail acima para receber o link de recuperação.';
    document.getElementById('email').focus();
    return;
  }
  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl() });
    if (error) throw error;
    formMessage.textContent = 'Se a conta existir, você receberá um e-mail para redefinir a senha.';
  } catch (error) {
    formMessage.textContent = 'Não foi possível enviar o link: ' + (error.message || 'erro de conexão.');
  }
});

modal.addEventListener('click', event => {
  if (event.target === modal) closeModal();
});
modal.querySelector('.close').addEventListener('click', closeModal);
document.getElementById('menuBtn').addEventListener('click', event => {
  event.stopPropagation();
  const menu = document.getElementById('navlinks');
  const open = !menu.classList.contains('open');
  menu.classList.toggle('open', open);
  event.currentTarget.setAttribute('aria-expanded', String(open));
});
document.querySelectorAll('.navlinks a').forEach(link => link.addEventListener('click', () => {
  document.getElementById('navlinks').classList.remove('open');
  document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
}));
document.addEventListener('click', event => {
  const menu = document.getElementById('navlinks');
  const button = document.getElementById('menuBtn');
  if (!menu.contains(event.target) && !button.contains(event.target)) {
    menu.classList.remove('open');
    button.setAttribute('aria-expanded', 'false');
  }
});

const accessButton = document.getElementById('accessButton');
const accessPanel = document.getElementById('accessPanel');
accessButton.addEventListener('click', () => {
  const open = accessPanel.hidden;
  accessPanel.hidden = !open;
  accessButton.setAttribute('aria-expanded', String(open));
  if (open) accessPanel.querySelector('button').focus();
});
document.querySelectorAll('[data-access]').forEach(button => button.addEventListener('click', () => {
  const enabled = document.body.classList.toggle(button.dataset.access);
  button.setAttribute('aria-pressed', String(enabled));
}));

document.getElementById('year').textContent = new Date().getFullYear();
if (supabaseClient) {
  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      showToast('Não foi possível restaurar a sessão: ' + error.message);
      return;
    }
    setAuthButton(data.session);
  }).catch(error => showToast('Não foi possível restaurar a sessão: ' + (error.message || 'erro de conexão.')));
  supabaseClient.auth.onAuthStateChange((event, session) => {
    setAuthButton(session);
    if (event === 'PASSWORD_RECOVERY') openModal('reset');
  });
}

const observer = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting) {
    entry.target.classList.add('visible');
    observer.unobserve(entry.target);
  }
}), { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach(element => observer.observe(element));

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeModal();
    if (!accessPanel.hidden) {
      accessPanel.hidden = true;
      accessButton.setAttribute('aria-expanded', 'false');
      accessButton.focus();
    }
    const menu = document.getElementById('navlinks');
    menu.classList.remove('open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
  }
  if (event.key === 'Tab' && modal.classList.contains('show')) {
    const focusable = [...modal.querySelectorAll('button:not([hidden]),input')].filter(element => element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

if (window.location.hash === '#cadastro') openModal('register');

let deferredInstallPrompt = null;
const installAppButton = document.getElementById('installAppButton');
function updateInstalledAppState() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  if (standalone) {
    installAppButton.textContent = 'Aplicativo instalado';
    installAppButton.disabled = true;
  }
}
updateInstalledAppState();
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installAppButton.textContent = 'Instalar aplicativo';
});
installAppButton.addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      showToast(choice.outcome === 'accepted' ? 'EduConnect instalado com sucesso.' : 'Instalação cancelada.');
      deferredInstallPrompt = null;
    } catch (error) {
      showToast('Não foi possível iniciar a instalação: ' + error.message);
    }
    return;
  }
  const isAppleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(navigator.userAgent) &&
    !/Chrome|Chromium|CriOS|Edg|FxiOS|OPiOS|Android/i.test(navigator.userAgent);
  if (isAppleMobile) {
    showToast('No iPhone/iPad, abra no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”. Para instalar no celular, use o endereço publicado em HTTPS; localhost só funciona neste computador.');
  } else if (isSafari) {
    showToast('No Safari do Mac, escolha Arquivo > Adicionar ao Dock. O endereço localhost instala apenas neste computador.');
  } else if (location.protocol === 'file:') {
    showToast('Para instalar, abra o EduConnect por HTTPS ou em localhost.');
  } else {
    showToast('Abra o menu do navegador e escolha “Instalar aplicativo” ou “Adicionar à tela inicial”.');
  }
});
window.addEventListener('appinstalled', () => {
  updateInstalledAppState();
  showToast('EduConnect instalado com sucesso.');
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./service-worker.js').catch(error => showToast('Não foi possível ativar o modo offline: ' + error.message));
}
