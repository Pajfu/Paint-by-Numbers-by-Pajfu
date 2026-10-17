const orderFolderStorage = createOrderFolderStorage(),
  rememberedOrderFolder = {
    handle: null,
    loaded: false,
    checking: false,
    revision: 0,
  };
function syncRememberedOrderFolder() {
  const remembered = rememberedOrderFolder,
    busy = operationBusy || orderPreparation.busy;
  $("orders-last-folder").hidden = !remembered.handle;
  $("orders-last-folder-name").textContent = remembered.handle
    ? "Ostatni folder: " + remembered.handle.name
    : "";
  $("orders-reopen").hidden = !!orderPreparation.folder;
  $("orders-reopen").disabled = busy || remembered.checking;
  $("orders-forget").disabled = busy;
}
function invalidateOrderFolderRestore() {
  rememberedOrderFolder.revision++;
  rememberedOrderFolder.checking = false;
}
async function rememberOrderFolder(handle) {
  invalidateOrderFolderRestore();
  const revision = rememberedOrderFolder.revision;
  rememberedOrderFolder.handle = handle;
  rememberedOrderFolder.loaded = true;
  syncRememberedOrderFolder();
  try {
    await orderFolderStorage.save(handle);
  } catch (_) {
    if (revision === rememberedOrderFolder.revision)
      orderMessage(
        "Folder otwarty, ale nie udało się go zapamiętać na kolejne uruchomienie. Możesz nadal pracować.",
      );
  }
}
async function restoreLastOrderFolder(requestAccess = false) {
  const memory = rememberedOrderFolder;
  if (
    window.PBN_ORDER_RUNNER ||
    orderPreparation.folder ||
    orderPreparation.busy ||
    operationBusy ||
    memory.checking ||
    tab !== "orders"
  )
    return;
  const revision = ++memory.revision,
    current = () =>
      revision === memory.revision &&
      tab === "orders" &&
      !orderPreparation.folder &&
      !orderPreparation.busy &&
      !operationBusy;
  memory.checking = true;
  syncOrderPreparationView();
  try {
    if (!memory.loaded) {
      const handle = await orderFolderStorage.load();
      if (!current()) return;
      if (
        handle &&
        (handle.kind !== "directory" ||
          typeof handle.queryPermission !== "function")
      )
        throw Error("Nieprawidłowy zapis folderu.");
      memory.handle = handle || null;
      memory.loaded = true;
    }
    if (!memory.handle || !current()) return;
    // Request only from the explicit button. Automatic entry never prompts.
    const permission = await (requestAccess
      ? memory.handle.requestPermission({ mode: "readwrite" })
      : memory.handle.queryPermission({ mode: "readwrite" }));
    if (!current()) return;
    if (permission !== "granted") {
      orderMessage(
        `Zapamiętano folder „${memory.handle.name}”. Kliknij „Otwórz ostatni folder”, aby przyznać dostęp, lub wybierz inny folder.`,
      );
      return;
    }
    // Do not run generation, save settings or replace any existing unsaved list.
    await readOrderFolder(memory.handle);
  } catch (_) {
    if (current())
      orderMessage(
        "Nie udało się otworzyć ostatniego folderu. Możesz ponowić dostęp lub wybrać folder ręcznie.",
        true,
      );
  } finally {
    if (revision === memory.revision) {
      memory.checking = false;
      syncOrderPreparationView();
    }
  }
}
$("orders-reopen").onclick = () => restoreLastOrderFolder(true);
$("orders-forget").onclick = async () => {
  if (operationBusy || orderPreparation.busy) return;
  invalidateOrderFolderRestore();
  const revision = rememberedOrderFolder.revision,
    previous = rememberedOrderFolder.handle;
  rememberedOrderFolder.handle = null;
  rememberedOrderFolder.loaded = true;
  syncOrderPreparationView();
  try {
    await orderFolderStorage.clear();
    if (revision !== rememberedOrderFolder.revision) return;
    rememberedOrderFolder.handle = null;
    rememberedOrderFolder.loaded = true;
    orderMessage(
      "Zapomniano ostatni folder. Pliki i otwarta lista zamówień pozostają zachowane.",
    );
  } catch (_) {
    if (revision === rememberedOrderFolder.revision) {
      rememberedOrderFolder.handle = previous;
      orderMessage("Nie udało się usunąć zapamiętanego wyboru folderu.", true);
    }
  }
  syncOrderPreparationView();
};
