const toast = document.getElementById('toast');
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 4500);
}

document.querySelectorAll('[data-plan]').forEach(button => {
  button.addEventListener('click', () => {
    showToast('Pagamento Pix ainda não configurado. Entre em contato com a escola para contratar este plano.');
  });
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./service-worker.js').catch(error => {
    showToast('Não foi possível ativar o modo offline: ' + error.message);
  });
}
