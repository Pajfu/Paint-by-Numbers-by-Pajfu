// A directory handle is structured-cloneable; paths and photo data are not stored.
function createOrderFolderStorage(database) {
  if (!arguments.length) {
    try {
      database = globalThis.indexedDB;
    } catch (_) {
      database = null;
    }
  }
  let pending = Promise.resolve();
  function perform(mode, value) {
    return new Promise((resolve, reject) => {
      let db,
        tx,
        done = false,
        result;
      const finish = (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        db?.close();
        error ? reject(error) : resolve(result);
      };
      const timer = setTimeout(() => {
        try {
          tx?.abort();
        } catch (_) {}
        finish(Error("Przekroczono czas dostępu do pamięci folderu."));
      }, 4000);
      try {
        if (!database) throw Error("Pamięć folderu jest niedostępna.");
        const open = database.open("pbn-order-preferences", 1);
        open.onupgradeneeded = () => {
          if (!done) open.result.createObjectStore("folders");
          else open.transaction.abort();
        };
        open.onerror = () => finish(open.error);
        open.onblocked = () =>
          finish(Error("Pamięć folderu jest zajęta przez inną kartę."));
        open.onsuccess = () => {
          db = open.result;
          if (done) return db.close();
          db.onversionchange = () => db.close();
          try {
            tx = db.transaction(
              "folders",
              mode === "load" ? "readonly" : "readwrite",
            );
            const store = tx.objectStore("folders"),
              request =
                mode === "load"
                  ? store.get("last-orders")
                  : mode === "save"
                    ? store.put(value, "last-orders")
                    : store.delete("last-orders");
            request.onsuccess = () => {
              result = request.result;
            };
            tx.oncomplete = () => finish();
            tx.onabort = tx.onerror = () =>
              finish(tx.error || Error("Nie udało się zapamiętać folderu."));
          } catch (e) {
            finish(e);
          }
        };
      } catch (e) {
        finish(e);
      }
    });
  }
  // Selection/forget commits keep their order even when IndexedDB opens slowly.
  const run = (mode, value) => {
    const result = pending.then(() => perform(mode, value));
    pending = result.catch(() => {});
    return result;
  };
  return {
    load: () => run("load"),
    save: (h) => run("save", h),
    clear: () => run("clear"),
  };
}
