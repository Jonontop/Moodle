(() => {
  'use strict';

  if (window.__vegovaExtLoaded) return;
  window.__vegovaExtLoaded = true;

  const API = '/__vegova/api/messages';
  const FILES_API = '/__vegova/api/files';
  const CHAT_ATTACHMENTS = '/__vegova/api/attachments/';
  const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;
  const MAX_PRIVATE_FILE_BYTES = 25 * 1024 * 1024;
  const EKM_HOME = '/ekm/';
  const IS_EKM_ROUTE = location.pathname === '/ekm' || location.pathname.startsWith('/ekm/');
  const LOCALE = (document.documentElement.lang || 'sl').toLowerCase().startsWith('en') ? 'en' : 'sl';
  const L = LOCALE === 'en' ? 'en-GB' : 'sl-SI';

  const STRINGS = {
    sl: {
      privateFiles: 'Zasebne datoteke',
      messages: 'Skupinski klepet',
      sideMenu: 'Orodja',
      close: 'Zapri',
      privateFilesIntro: 'Tu lahko naložite svoje zasebne datoteke in jih prenesete ali izbrišete.',
      privateFilesLocalNote: 'Datoteke se shranijo na strežniku in so vezane na vaš račun.',
      selectFiles: 'Izberite datoteke',
      selectedFiles: 'Izbrane datoteke',
      uploadFiles: 'Naloži datoteke',
      uploading: 'Nalaganje ...',
      uploadedFiles: 'Naložene datoteke',
      noPrivateFiles: 'Nimate še naloženih datotek.',
      download: 'Prenesi',
      delete: 'Izbriši',
      deleteFile: 'Izbriši datoteko',
      uploadSuccess: 'Datoteke so naložene.',
      fileDeleted: 'Datoteka je izbrisana.',
      uploadError: 'Datotek ni bilo mogoče naložiti ali izbrisati.',
      filesLoadError: 'Datotek ni bilo mogoče prebrati.',
      loadingFiles: 'Nalaganje ...',
      loadingMessages: 'Nalaganje sporočil ...',
      messagesIntro: 'Skupinski klepet za vse uporabnike. Vsak lahko napiše sporočilo in vsi ga vidijo.',
      messagesLocalNote: 'Sporočila so shranjena na tem strežniku in so skupna vsem uporabnikom tega ovitka.',
      chatLog: 'Skupinski klepet',
      noMessages: 'Ni še sporočil. Napišite prvo sporočilo.',
      newMessage: 'Novo sporočilo',
      messagePlaceholder: 'Vnesite sporočilo ...',
      chatCodeHint: 'Koda: ovijte jo s tremi znaki ``` (primer: ```koda```).',
      attachFile: 'Pripni datoteko',
      removeFile: 'Odstrani datoteko',
      fileTooLarge: 'Datoteka je prevelika. Največja velikost je 10 MB.',
      privateFileTooLarge: 'Datoteka je prevelika. Največja velikost je 25 MB.',
      copyCode: 'Kopiraj',
      copied: 'Kopirano!',
      copyFailed: 'Kopiranje ni uspelo.',
      you: 'Vi',
      send: 'Pošlji',
      anonymous: 'Uporabnik',
      messageSendError: 'Sporočila ni bilo mogoče poslati.',
      messagesLoadError: 'Sporočil ni bilo mogoče prebrati.',
    },
    en: {
      privateFiles: 'Private files',
      messages: 'Shared chat',
      sideMenu: 'Tools',
      close: 'Close',
      privateFilesIntro: 'Upload your private files here, then download or delete them.',
      privateFilesLocalNote: 'Files are stored on the server and belong to your account.',
      selectFiles: 'Select files',
      selectedFiles: 'Selected files',
      uploadFiles: 'Upload files',
      uploading: 'Uploading ...',
      uploadedFiles: 'Uploaded files',
      noPrivateFiles: 'You have no uploaded files yet.',
      download: 'Download',
      delete: 'Delete',
      deleteFile: 'Delete file',
      uploadSuccess: 'Files uploaded.',
      fileDeleted: 'File deleted.',
      uploadError: 'Could not upload or delete files.',
      filesLoadError: 'Could not read your files.',
      loadingFiles: 'Loading ...',
      loadingMessages: 'Loading messages ...',
      messagesIntro: 'A shared chat for all users. Anyone can send a message and everyone can see it.',
      messagesLocalNote: 'Messages are stored on this server and shared by all users of this wrapper.',
      chatLog: 'Shared chat',
      noMessages: 'No messages yet. Write the first one.',
      newMessage: 'New message',
      messagePlaceholder: 'Write a message ...',
      chatCodeHint: 'Code: wrap it in three ``` marks (example: ```code```).',
      attachFile: 'Attach file',
      removeFile: 'Remove file',
      fileTooLarge: 'The file is too large. The maximum size is 10 MB.',
      privateFileTooLarge: 'The file is too large. The maximum size is 25 MB.',
      copyCode: 'Copy',
      copied: 'Copied!',
      copyFailed: 'Could not copy.',
      you: 'You',
      send: 'Send',
      anonymous: 'User',
      messageSendError: 'Could not send the message.',
      messagesLoadError: 'Could not load messages.',
    },
  };

  function t(key) {
    return STRINGS[LOCALE][key] || STRINGS.sl[key] || key;
  }

  function h(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function newId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }

  function currentUserId() {
    const cfg = window.M && window.M.cfg;
    const id = cfg && Number(cfg.userId);
    return id > 0 ? id : 0;
  }

  function currentUserName() {
    const selectors = [
      '[data-region="usermenu"] .usertext',
      '.usermenu .usertext',
      '.usermenu .userbutton .usertext',
      '.logininfo a',
      'li.avatar-user .username-movil',
      'li.avatar-user .user-header .name',
    ];

    for (const selector of selectors) {
      const el = document.querySelector(selector);
      const text = el && el.textContent ? el.textContent.replace(/\s+/g, ' ').trim() : '';
      if (text) return text;
    }

    const id = currentUserId();
    return id ? `${t('anonymous')} ${id}` : '';
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    const units = ['KB', 'MB', 'GB'];
    let size = value / 1024;
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index += 1;
    }
    return `${new Intl.NumberFormat(L, { maximumFractionDigits: 1 }).format(size)} ${units[index]}`;
  }

  function formatDate(timestamp) {
    try {
      return new Intl.DateTimeFormat(L, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp));
    } catch {
      return new Date(timestamp).toLocaleString();
    }
  }

  function formatTime(timestamp) {
    try {
      return new Intl.DateTimeFormat(L, { hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp));
    } catch {
      return new Date(timestamp).toLocaleTimeString();
    }
  }

  // ---------- Profile menu injection ----------

  let menuSyncTimer = 0;
  let ownerReady = Promise.resolve();

  function findProfileMenus() {
    const menus = new Set();

    document.querySelectorAll('[data-region="usermenu"] .dropdown-menu, .usermenu .dropdown-menu').forEach((menu) => {
      menus.add(menu);
    });

    document.querySelectorAll('.dropdown-menu').forEach((menu) => {
      if (
        menu.querySelector(
          'a[href*="/login/logout.php"], a[href*="/user/profile.php"], a[href*="/user/preferences.php"]',
        )
      ) {
        menus.add(menu);
      }
    });

    return menus;
  }

  function closeMoodleDropdown(menu) {
    const container = menu.closest('.dropdown, .dropup, .btn-group') || menu.parentElement;
    menu.classList.remove('show');
    if (container) {
      container.classList.remove('show', 'open');
      container.querySelectorAll('[aria-expanded="true"]').forEach((toggle) => {
        toggle.setAttribute('aria-expanded', 'false');
      });
    }
  }

  function bindNativePrivateFiles(menu) {
    const nativeLink = Array.from(menu.querySelectorAll('a')).find((item) =>
      /\/user\/files\.php(\?|$)/.test(item.getAttribute('href') || ''),
    );
    if (!nativeLink) return null;
    if (nativeLink.dataset.vegovaFilesBound) return nativeLink;
    nativeLink.dataset.vegovaFilesBound = '1';

    nativeLink.addEventListener('click', (event) => {
      if (
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      closeMoodleDropdown(menu);
      openPanel('files');
    });
    return nativeLink;
  }

  function addMenuItems(menu) {
    const nativeFiles = bindNativePrivateFiles(menu);
    if (menu.querySelector('[data-vegova-ext-item]')) return;

    const logout = Array.from(menu.querySelectorAll('a, button')).find((item) =>
      (item.getAttribute('href') || '').includes('/login/logout.php'),
    );

    const items = [];
    if (IS_EKM_ROUTE) items.push({ href: '/', label: 'Moodle' });
    else items.push({ href: EKM_HOME, label: 'EKM' });

    for (const item of items) {
      const link = h('a', 'dropdown-item vegova-ext-menu-item', item.label);
      link.setAttribute('role', 'menuitem');
      link.href = item.href;
      link.dataset.vegovaExtItem = 'app-link';
      if (logout && logout.parentNode === menu) menu.insertBefore(link, logout);
      else menu.appendChild(link);
    }
  }

  // ---------- EKM (Chamilo) menu injection ----------

  function findEkmMenus() {
    const menus = new Set();
    document.querySelectorAll('li.avatar-user ul.dropdown-menu').forEach((menu) => {
      menus.add(menu);
    });
    return menus;
  }

  function addEkmMenuItems(menu) {
    if (menu.querySelector('[data-vegova-ext-item]')) return;

    const logoutLink = menu.querySelector('a#logout_button, a[href*="logout=logout"]');
    const logoutItem = logoutLink ? logoutLink.closest('li') : null;

    const items = [{ href: '/', icon: 'fa-graduation-cap', label: 'Moodle' }];

    for (const item of items) {
      const row = h('li', 'user-body');
      const link = h('a');
      const icon = h('em', `fa ${item.icon}`);
      icon.setAttribute('aria-hidden', 'true');
      link.href = item.href;
      link.title = item.label;
      link.dataset.vegovaExtItem = 'app-link';
      link.append(icon, document.createTextNode(` ${item.label}`));
      row.append(link);
      if (logoutItem && logoutItem.parentNode === menu) menu.insertBefore(row, logoutItem);
      else menu.append(row);
    }
  }

  // ---------- Right-side hidden menu ----------

  let sideMenu = null;

  const SIDE_ICONS = {
    files:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>',
    messages:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
  };

  function closeSideMenu() {
    if (!sideMenu) return;
    sideMenu.panel.hidden = true;
    sideMenu.toggle.setAttribute('aria-expanded', 'false');
  }

  function openSideMenu() {
    if (!sideMenu) return;
    sideMenu.panel.hidden = false;
    sideMenu.toggle.setAttribute('aria-expanded', 'true');
  }

  function ensureSideMenu() {
    if (sideMenu && document.body.contains(sideMenu.root)) return sideMenu;
    const root = h('div', 'vegova-ext-side');
    root.dataset.vegovaExtSide = '1';

    const panel = h('div', 'vegova-ext-side-panel');
    panel.id = 'vegova-ext-side-panel';
    panel.hidden = true;

    const items = [
      { action: 'files', label: t('privateFiles') },
      { action: 'messages', label: t('messages') },
    ];
    for (const item of items) {
      const button = h('button', 'vegova-ext-side-item');
      button.type = 'button';
      const icon = h('span', 'vegova-ext-side-icon');
      icon.innerHTML = SIDE_ICONS[item.action] || '';
      button.append(icon, document.createTextNode(item.label));
      button.addEventListener('click', () => {
        closeSideMenu();
        openPanel(item.action);
      });
      panel.append(button);
    }

    const toggle = h('button', 'vegova-ext-side-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', 'vegova-ext-side-panel');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', t('sideMenu'));
    toggle.title = t('sideMenu');
    toggle.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M15 18l-6-6 6-6"></path></svg>';
    toggle.addEventListener('click', () => {
      if (panel.hidden) openSideMenu();
      else closeSideMenu();
    });

    root.append(panel, toggle);
    document.body.append(root);
    sideMenu = { root, panel, toggle };

    document.addEventListener('mousedown', (event) => {
      if (!sideMenu || sideMenu.panel.hidden) return;
      if (event.target instanceof Node && !sideMenu.root.contains(event.target)) closeSideMenu();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && sideMenu && !sideMenu.panel.hidden) closeSideMenu();
    });
    return sideMenu;
  }

  function syncMenus() {
    findProfileMenus().forEach(addMenuItems);
    findEkmMenus().forEach(addEkmMenuItems);
  }

  function scheduleMenuSync() {
    window.clearTimeout(menuSyncTimer);
    menuSyncTimer = window.setTimeout(syncMenus, 100);
  }

  function startMenuSync() {
    ownerReady = rememberMoodleOwner();
    ensureSideMenu();
    syncMenus();
    window.setTimeout(syncMenus, 600);
    window.setTimeout(syncMenus, 1800);
    window.setTimeout(syncMenus, 3500);

    const observer = new MutationObserver(scheduleMenuSync);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // ---------- Modal shell ----------

  let activeModal = null;

  function onModalKeydown(event) {
    if (event.key === 'Escape') closePanel();
  }

  function closePanel() {
    if (!activeModal) return;
    if (activeModal.cleanup) activeModal.cleanup();
    activeModal.backdrop.remove();
    document.documentElement.style.overflow = activeModal.previousOverflow;
    activeModal = null;
    document.removeEventListener('keydown', onModalKeydown);
  }

  function buildModal(title) {
    closePanel();

    const previousOverflow = document.documentElement.style.overflow;
    const backdrop = h('div', 'vegova-ext-backdrop');
    const dialog = h('div', 'vegova-ext-modal');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'vegova-ext-modal-title');

    const header = h('div', 'vegova-ext-modal-header');
    const heading = h('h2', 'vegova-ext-modal-title', title);
    heading.id = 'vegova-ext-modal-title';
    const closeButton = h('button', 'vegova-ext-close', '×');
    closeButton.type = 'button';
    closeButton.setAttribute('aria-label', t('close'));
    closeButton.addEventListener('click', closePanel);
    header.append(heading, closeButton);

    const body = h('div', 'vegova-ext-modal-body');
    dialog.append(header, body);
    backdrop.append(dialog);
    backdrop.addEventListener('mousedown', (event) => {
      if (event.target === backdrop) closePanel();
    });

    document.body.append(backdrop);
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onModalKeydown);

    activeModal = { backdrop, dialog, body, cleanup: null, previousOverflow };
    window.requestAnimationFrame(() => closeButton.focus());
    return activeModal;
  }

  function openPanel(action) {
    if (action === 'files') openFilesPanel();
    else if (action === 'messages') openMessagesPanel();
  }

  // ---------- Private files (wrapper server) ----------

  // One owner is shared by Moodle and EKM pages on the same browser.
  // When a Moodle user is signed in, the owner is tied to that Moodle account
  // and stored so EKM pages use the same files.
  const OWNER_STORAGE_KEY = 'vegova_wrapper_owner';
  const OWNER_PATTERN = /^[a-zA-Z0-9:_-]{1,120}$/;

  function readStorage(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors.
    }
  }

  function removeStorage(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage errors.
    }
  }

  function storedOwner() {
    const stored = readStorage(OWNER_STORAGE_KEY);
    return OWNER_PATTERN.test(stored) ? stored : '';
  }

  function browserOwner() {
    let anonymous = readStorage('vegova_wrapper_anon');
    if (!anonymous) {
      anonymous = newId();
      writeStorage('vegova_wrapper_anon', anonymous);
    }
    return `browser:${anonymous}`;
  }

  async function moveStoredFiles(from, to) {
    const response = await fetch(`${FILES_API}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ from, to }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json().catch(() => ({}));
  }

  // One stored owner is shared by Moodle and EKM on the same browser.
  // Signed out on Moodle: clear the stored owner.
  // Signed in on Moodle: move browser-owned files to the Moodle user owner.
  async function rememberMoodleOwner() {
    if (IS_EKM_ROUTE) return;

    const id = currentUserId();
    if (!id) {
      removeStorage(OWNER_STORAGE_KEY);
      return;
    }

    const owner = `moodle-user:${id}`;
    const stored = storedOwner();
    const anonymous = readStorage('vegova_wrapper_anon');
    const candidates = new Set();
    if (stored.startsWith('browser:')) candidates.add(stored);
    if (anonymous) candidates.add(`browser:${anonymous}`);
    candidates.delete(owner);

    for (const from of candidates) {
      try {
        await moveStoredFiles(from, owner);
      } catch (error) {
        console.error('Could not move browser files:', error);
        writeStorage(OWNER_STORAGE_KEY, owner);
        return;
      }
    }

    if (anonymous) removeStorage('vegova_wrapper_anon');
    writeStorage(OWNER_STORAGE_KEY, owner);
  }

  function filesOwner() {
    const userId = currentUserId();
    if (userId) {
      const owner = `moodle-user:${userId}`;
      writeStorage(OWNER_STORAGE_KEY, owner);
      return owner;
    }

    const stored = storedOwner();
    if (stored) return stored;
    return browserOwner();
  }

  function fileUrl(id, owner) {
    return `${FILES_API}/${encodeURIComponent(id)}?owner=${encodeURIComponent(owner)}`;
  }

  async function listStoredFiles(owner) {
    const response = await fetch(`${FILES_API}?owner=${encodeURIComponent(owner)}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data || !Array.isArray(data.files)) throw new Error('Bad response');
    return data.files;
  }

  async function addStoredFile(owner, file) {
    const payload = new FormData();
    payload.append('owner', owner);
    payload.append('file', file, file.name);
    const response = await fetch(FILES_API, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: payload,
    });
    if (!response.ok) {
      let code = '';
      try {
        const data = await response.json();
        code = data && data.error ? data.error : '';
      } catch {
        code = '';
      }
      if (response.status === 413 || code === 'file_too_large') throw new Error('file_too_large');
      throw new Error(`HTTP ${response.status}`);
    }
  }

  async function removeStoredFile(owner, id) {
    const response = await fetch(fileUrl(id, owner), {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  }

  function downloadStoredFile(file, owner) {
    const link = document.createElement('a');
    link.href = fileUrl(file.id, owner);
    link.download = file.name || 'file';
    document.body.append(link);
    link.click();
    link.remove();
  }

  const FILE_ICON =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path></svg>';

  function openFilesPanel() {
    const modal = buildModal(t('privateFiles'));
    const { body } = modal;

    body.append(h('p', 'vegova-ext-intro', t('privateFilesIntro')));
    body.append(h('p', 'vegova-ext-note', t('privateFilesLocalNote')));

    const errorBox = h('div', 'vegova-ext-error');
    errorBox.hidden = true;
    errorBox.setAttribute('role', 'alert');
    body.append(errorBox);

    function setError(message) {
      errorBox.textContent = message || '';
      errorBox.hidden = !message;
    }

    const form = h('form', 'vegova-ext-upload-form');
    const input = h('input', 'vegova-ext-file-input');
    input.type = 'file';
    input.multiple = true;
    input.id = 'vegova-ext-file-input';
    input.setAttribute('aria-label', t('selectFiles'));
    const uploadButton = h('button', 'vegova-ext-btn vegova-ext-btn-primary', t('uploadFiles'));
    uploadButton.type = 'submit';
    form.append(input, uploadButton);

    const selected = h('p', 'vegova-ext-selected', '');
    const sectionTitle = h('h3', 'vegova-ext-section-title', t('uploadedFiles'));
    const listWrap = h('div');
    listWrap.append(h('p', 'vegova-ext-muted', t('loadingFiles')));
    body.append(form, selected, sectionTitle, listWrap);

    let busy = false;

    function updateControls() {
      const files = Array.from(input.files || []);
      selected.textContent = files.length ? `${t('selectedFiles')}: ${files.map((file) => file.name).join(', ')}` : '';
      uploadButton.disabled = busy || files.length === 0;
    }

    function renderFiles(files) {
      listWrap.textContent = '';
      if (!files.length) {
        listWrap.append(h('p', 'vegova-ext-empty', t('noPrivateFiles')));
        return;
      }

      const list = h('ul', 'vegova-ext-file-list');
      for (const file of files) {
        const row = h('li', 'vegova-ext-file-row');
        const icon = h('span', 'vegova-ext-file-icon');
        icon.innerHTML = FILE_ICON;

        const info = h('span', 'vegova-ext-file-info');
        const name = h('span', 'vegova-ext-file-name', file.name);
        name.title = file.name;
        const meta = h('span', 'vegova-ext-file-meta', `${formatBytes(file.size)} · ${formatDate(file.addedAt)}`);
        info.append(name, meta);

        const actions = h('span', 'vegova-ext-file-actions');
        const downloadButton = h('button', 'vegova-ext-btn vegova-ext-btn-secondary', t('download'));
        downloadButton.type = 'button';
        downloadButton.addEventListener('click', () => downloadStoredFile(file, filesOwner()));

        const deleteButton = h('button', 'vegova-ext-btn vegova-ext-btn-danger', t('delete'));
        deleteButton.type = 'button';
        deleteButton.setAttribute('aria-label', `${t('deleteFile')}: ${file.name}`);
        deleteButton.addEventListener('click', async () => {
          deleteButton.disabled = true;
          try {
            await removeStoredFile(filesOwner(), file.id);
            showToast(t('fileDeleted'));
            await refresh();
          } catch (error) {
            console.error(error);
            setError(t('uploadError'));
            deleteButton.disabled = false;
          }
        });

        actions.append(downloadButton, deleteButton);
        row.append(icon, info, actions);
        list.append(row);
      }
      listWrap.append(list);
    }

    async function refresh(clearError = true) {
      try {
        await ownerReady;
        const files = await listStoredFiles(filesOwner());
        if (clearError) setError('');
        renderFiles(files);
      } catch (error) {
        console.error(error);
        setError(t('filesLoadError'));
        listWrap.textContent = '';
      }
    }

    input.addEventListener('change', updateControls);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const files = Array.from(input.files || []);
      if (!files.length || busy) return;

      busy = true;
      uploadButton.textContent = t('uploading');
      updateControls();

      try {
        await ownerReady;
        const owner = filesOwner();
        let uploaded = 0;
        let tooLarge = false;
        let failed = false;

        for (const file of files) {
          if (file.size > MAX_PRIVATE_FILE_BYTES) {
            tooLarge = true;
            continue;
          }
          try {
            await addStoredFile(owner, file);
            uploaded += 1;
          } catch (error) {
            console.error(error);
            if (error && error.message === 'file_too_large') tooLarge = true;
            else failed = true;
          }
        }

        if (uploaded > 0) {
          input.value = '';
          showToast(t('uploadSuccess'));
        }
        await refresh(false);
        if (tooLarge) setError(t('privateFileTooLarge'));
        else if (failed) setError(t('uploadError'));
        else setError('');
      } catch (error) {
        console.error(error);
        setError(t('uploadError'));
      } finally {
        busy = false;
        uploadButton.textContent = t('uploadFiles');
        updateControls();
      }
    });

    updateControls();
    void refresh();
  }

  // ---------- Shared chat (wrapper server) ----------

  const PAPERCLIP_ICON =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21.44 11.05l-9.19 9.19a5 5 0 0 1-7.07-7.07l9.19-9.19a3.5 3.5 0 0 1 4.95 4.95l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>';

  function parseChatText(text) {
    const source = String(text || '').replace(/\r\n?/g, '\n');
    const fence = '```';
    const segments = [];
    let index = 0;

    while (index < source.length) {
      const start = source.indexOf(fence, index);
      if (start === -1) {
        segments.push({ type: 'text', value: source.slice(index) });
        break;
      }
      if (start > index) segments.push({ type: 'text', value: source.slice(index, start) });

      const end = source.indexOf(fence, start + fence.length);
      if (end === -1) {
        segments.push({ type: 'text', value: source.slice(start) });
        break;
      }

      let content = source.slice(start + fence.length, end).replace(/\r\n?/g, '\n');
      let language = '';
      const newline = content.indexOf('\n');
      if (newline === -1) {
        content = content.trim();
      } else {
        const firstLine = content.slice(0, newline).trim();
        if (/^[a-zA-Z0-9_+#.-]{1,20}$/.test(firstLine)) {
          language = firstLine;
          content = content.slice(newline + 1);
        } else if (content.startsWith('\n')) {
          content = content.slice(1);
        }
        if (content.endsWith('\n')) content = content.slice(0, -1);
      }

      segments.push({ type: 'code', value: content, language });
      index = end + fence.length;
    }

    return segments.filter((segment) => segment.type === 'code' || segment.value.length > 0);
  }

  function renderChatText(bubble, text) {
    const segments = parseChatText(text);
    segments.forEach((segment, index) => {
      if (segment.type === 'text') {
        let value = segment.value;
        if (index > 0) value = value.replace(/^\n/, '');
        if (index < segments.length - 1) value = value.replace(/\n$/, '');
        if (!value) return;
        bubble.append(h('div', 'vegova-ext-chat-text', value));
        return;
      }

      const block = h('div', 'vegova-ext-code-block');
      const header = h('div', 'vegova-ext-code-header');
      header.append(h('span', 'vegova-ext-code-lang', segment.language));
      const copyButton = h('button', 'vegova-ext-code-copy', t('copyCode'));
      copyButton.type = 'button';
      copyButton.setAttribute('aria-label', t('copyCode'));
      header.append(copyButton);

      const pre = h('pre', 'vegova-ext-code-pre');
      pre.append(h('code', 'vegova-ext-code', segment.value));
      block.append(header, pre);
      bubble.append(block);
    });
  }

  function renderChatAttachment(bubble, file) {
    if (!file || typeof file.id !== 'string') return;

    const name = file.name || 'datoteka';
    const link = h('a', 'vegova-ext-chat-file');
    link.href = `${CHAT_ATTACHMENTS}${encodeURIComponent(file.id)}`;
    link.setAttribute('download', name);
    link.title = `${t('download')}: ${name}`;

    const icon = h('span', 'vegova-ext-chat-file-icon');
    icon.innerHTML = FILE_ICON;
    const info = h('span', 'vegova-ext-chat-file-info');
    const fileName = h('span', 'vegova-ext-chat-file-name', name);
    fileName.title = name;
    const meta = h('span', 'vegova-ext-chat-file-meta', formatBytes(file.size));
    info.append(fileName, meta);
    const action = h('span', 'vegova-ext-chat-file-download', t('download'));
    link.append(icon, info, action);
    bubble.append(link);
  }

  async function copyTextToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall back to the old copy command below.
      }
    }

    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    helper.style.pointerEvents = 'none';
    document.body.append(helper);
    helper.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    helper.remove();
    return copied;
  }

  function openMessagesPanel() {
    const modal = buildModal(t('messages'));
    const { body } = modal;

    body.append(h('p', 'vegova-ext-intro', t('messagesIntro')));
    body.append(h('p', 'vegova-ext-note', t('messagesLocalNote')));

    const errorBox = h('div', 'vegova-ext-error');
    errorBox.hidden = true;
    errorBox.setAttribute('role', 'alert');
    body.append(errorBox);

    function setError(message) {
      errorBox.textContent = message || '';
      errorBox.hidden = !message;
    }

    const chatWindow = h('div', 'vegova-ext-chat-window');
    chatWindow.setAttribute('role', 'log');
    chatWindow.setAttribute('aria-live', 'polite');
    chatWindow.setAttribute('aria-label', t('chatLog'));
    chatWindow.tabIndex = 0;
    const list = h('div', 'vegova-ext-chat-list');
    const loading = h('div', 'vegova-ext-chat-empty', t('loadingMessages'));
    list.append(loading);
    chatWindow.append(list);

    const form = h('form', 'vegova-ext-chat-form');
    const label = h('label', 'vegova-ext-chat-label', t('newMessage'));
    label.htmlFor = 'vegova-ext-chat-input';

    const selectedRow = h('div', 'vegova-ext-chat-selected');
    selectedRow.hidden = true;

    const row = h('div', 'vegova-ext-chat-row');
    const fileInput = h('input', 'vegova-ext-chat-file-input');
    fileInput.type = 'file';
    fileInput.id = 'vegova-ext-chat-file-input';
    fileInput.hidden = true;

    const attachButton = h('button', 'vegova-ext-btn vegova-ext-btn-secondary vegova-ext-chat-attach-btn');
    attachButton.type = 'button';
    attachButton.setAttribute('aria-label', t('attachFile'));
    attachButton.title = t('attachFile');
    const attachIcon = h('span', 'vegova-ext-chat-attach-icon');
    attachIcon.innerHTML = PAPERCLIP_ICON;
    attachButton.append(attachIcon, h('span', 'vegova-ext-chat-attach-text', t('attachFile')));

    const input = h('textarea', 'vegova-ext-chat-input');
    input.rows = 2;
    input.id = 'vegova-ext-chat-input';
    input.maxLength = 2000;
    input.autocomplete = 'off';
    input.placeholder = t('messagePlaceholder');

    const sendButton = h('button', 'vegova-ext-btn vegova-ext-btn-primary', t('send'));
    sendButton.type = 'submit';
    row.append(attachButton, fileInput, input, sendButton);

    const hint = h('p', 'vegova-ext-chat-hint', t('chatCodeHint'));
    form.append(label, selectedRow, row, hint);
    body.append(chatWindow, form);

    let selectedFile = null;
    let sending = false;
    let hasLoaded = false;
    let lastSnapshot = null;
    let fetchSequence = 0;

    function renderSelectedFile() {
      selectedRow.textContent = '';
      selectedRow.hidden = !selectedFile;
      if (!selectedFile) return;

      const icon = h('span', 'vegova-ext-chat-selected-icon');
      icon.innerHTML = FILE_ICON;
      const info = h('span', 'vegova-ext-chat-selected-info');
      const name = h('span', 'vegova-ext-chat-selected-name', selectedFile.name);
      name.title = selectedFile.name;
      const size = h('span', 'vegova-ext-chat-selected-size', formatBytes(selectedFile.size));
      info.append(name, size);

      const remove = h('button', 'vegova-ext-chat-selected-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', t('removeFile'));
      remove.title = t('removeFile');
      remove.addEventListener('click', () => {
        selectedFile = null;
        fileInput.value = '';
        renderSelectedFile();
        updateSendButton();
        input.focus();
      });

      selectedRow.append(icon, info, remove);
    }

    function updateSendButton() {
      sendButton.disabled = sending || (!input.value.trim() && !selectedFile);
      attachButton.disabled = sending;
    }

    function renderMessages(messages) {
      list.textContent = '';
      if (!messages.length) {
        list.append(h('div', 'vegova-ext-chat-empty', t('noMessages')));
        return;
      }

      const me = currentUserName();
      for (const message of messages) {
        const own = Boolean(me) && message.sender === me;
        const item = h('div', `vegova-ext-chat-message${own ? ' is-own' : ''}`);
        const meta = h('div', 'vegova-ext-chat-meta');
        const sender = h('span', 'vegova-ext-chat-sender', own ? t('you') : message.sender);
        const time = h('span', 'vegova-ext-chat-time', formatTime(message.sentAt));
        meta.append(sender, time);

        const bubble = h('div', 'vegova-ext-chat-bubble');
        if (message.text) renderChatText(bubble, message.text);
        if (message.file) renderChatAttachment(bubble, message.file);
        item.append(meta, bubble);
        list.append(item);
      }
      chatWindow.scrollTop = chatWindow.scrollHeight;
    }

    async function refreshMessages() {
      const sequence = ++fetchSequence;
      try {
        const response = await fetch(API, {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (!Array.isArray(data.messages)) throw new Error('Bad response');
        if (sequence !== fetchSequence) return;

        setError('');
        const snapshot = data.messages.map((message) => message.id).join(',');
        if (!hasLoaded || snapshot !== lastSnapshot) {
          hasLoaded = true;
          lastSnapshot = snapshot;
          renderMessages(data.messages);
        }
      } catch (error) {
        if (sequence !== fetchSequence) return;
        console.error(error);
        if (!hasLoaded) setError(t('messagesLoadError'));
      }
    }

    list.addEventListener('click', async (event) => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest('.vegova-ext-code-copy');
      if (!button) return;
      const block = button.closest('.vegova-ext-code-block');
      const code = block ? block.querySelector('.vegova-ext-code') : null;
      if (!code) return;

      const copied = await copyTextToClipboard(code.textContent || '');
      if (!copied) {
        showToast(t('copyFailed'));
        return;
      }
      button.textContent = t('copied');
      button.classList.add('is-copied');
      window.setTimeout(() => {
        if (!button.isConnected) return;
        button.textContent = t('copyCode');
        button.classList.remove('is-copied');
      }, 1600);
    });

    input.addEventListener('input', updateSendButton);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }
    });

    attachButton.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
      if (file && file.size > MAX_CHAT_FILE_BYTES) {
        selectedFile = null;
        fileInput.value = '';
        setError(t('fileTooLarge'));
      } else {
        selectedFile = file;
        if (file) setError('');
      }
      renderSelectedFile();
      updateSendButton();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if ((!text && !selectedFile) || sending) return;
      if (selectedFile && selectedFile.size > MAX_CHAT_FILE_BYTES) {
        setError(t('fileTooLarge'));
        return;
      }

      sending = true;
      updateSendButton();
      try {
        const payload = new FormData();
        payload.append('sender', currentUserName() || t('anonymous'));
        payload.append('text', text);
        if (selectedFile) payload.append('file', selectedFile, selectedFile.name);

        const response = await fetch(API, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: payload,
        });
        if (!response.ok) {
          let code = '';
          try {
            const errorData = await response.json();
            code = errorData && errorData.error ? errorData.error : '';
          } catch {
            code = '';
          }
          if (response.status === 413 || code === 'file_too_large') throw new Error('file_too_large');
          throw new Error(`HTTP ${response.status}`);
        }
        input.value = '';
        selectedFile = null;
        fileInput.value = '';
        renderSelectedFile();
        setError('');
        await refreshMessages();
      } catch (error) {
        console.error(error);
        setError(error && error.message === 'file_too_large' ? t('fileTooLarge') : t('messageSendError'));
      } finally {
        sending = false;
        updateSendButton();
        input.focus();
      }
    });

    const timer = window.setInterval(() => {
      if (!document.body.contains(modal.backdrop)) {
        window.clearInterval(timer);
        return;
      }
      void refreshMessages();
    }, 3000);
    modal.cleanup = () => window.clearInterval(timer);

    updateSendButton();
    void refreshMessages();
    window.requestAnimationFrame(() => input.focus());
  }

  // ---------- Toast ----------

  let toastTimer = 0;

  function showToast(message) {
    let toast = document.querySelector('.vegova-ext-toast');
    if (!toast) {
      toast = h('div', 'vegova-ext-toast');
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2600);
  }

  // ---------- Start ----------

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startMenuSync, { once: true });
  } else {
    startMenuSync();
  }
})();
