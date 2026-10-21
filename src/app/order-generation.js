// Shared executor for one photo; callers own the operation and its progress.
async function executeOrderPhoto(order, row, token, progress, resources = {}) {
  resources = {
    ...resources,
    palette: defaultOrderPalette(row.settings.paletteId),
  };
  if (row.variant === "ai") await prepareOrderAI(order, row, token, progress);
  const detectors = orderDetectorPool.acquire();
  resources.detectors = detectors;
  let runner;
  const check = () => checkOperation(token),
    cancel = () => runner?.api.cancel();
  cancellationListeners.add(cancel);
  try {
    runner = await createOrderRunner(check);
    return await writeOrderResult(
      OrderFolders,
      order,
      row,
      (input, emit) =>
        runner.api.run(
          input,
          emit,
          (text) => {
            if (operation === token) progress(text);
          },
          resources,
        ),
      check,
    );
  } finally {
    cancellationListeners.delete(cancel);
    runner?.dispose();
    detectors.release();
  }
}
async function generateOrderPhoto(order, row) {
  if (
    operationBusy ||
    orderPreparation.busy ||
    orderCropSession ||
    !OrderFolders.cropCurrent(row)
  )
    return;
  if (
    (row.result || row.aiResult) &&
    !confirm(
      "Wygenerować nową wersję? Poprzednie wyniki i ręczne poprawki pozostaną zachowane.",
    )
  )
    return;
  return exclusive(async (token) => {
    orderPreparation.busy = true;
    syncOrderPreparationView();

    try {
      orderMessage(`Przygotowanie: ${order.name} / ${row.name}…`);
      const outcomes = [],
        failures = [];
      for (const variant of row.variant === "ai"
        ? [row]
        : OrderFolders.variants(row)) {
        try {
          const outcome = await executeOrderPhoto(
            order,
            variant,
            token,
            (text) => {
              orderMessage(`${order.name} / ${row.name}: ${text}`);
              msg(text);
            },
          );
          outcomes.push(outcome);
        } catch (error) {
          checkOperation(token);
          failures.push(
            (variant.variant === "ai" ? "AI: " : "Źródłowy: ") + error.message,
          );
        }
      }
      if (failures.length)
        throw Error(
          `Ukończone warianty: ${outcomes.length}. ` + failures.join(" "),
        );
      const outcome = outcomes.at(-1);
      const needsReview = outcomes.some((x) => x.status === "review");
      orderMessage(
        outcomes.length > 1
          ? `Zapisano ${outcomes.length} warianty. Do poprawy: ${outcomes.filter((x) => x.status === "review").length}. Każdy wariant oceń osobno.`
          : outcome.status === "generated"
            ? "Zapisano komplet wyników. Oczekuje oceny wyglądu. Folder: wyniki/" +
              outcome.version
            : "Wzór wymaga poprawy. Zapisano projekt .pbn, podgląd i raport; szablony do druku pozostały zablokowane. Folder: wyniki/" +
              outcome.version,
      );
      msg(
        !needsReview
          ? "Zamówienie wygenerowane i zapisane."
          : "Zapisano projekt zamówienia do poprawy.",
      );
    } catch (e) {
      const text =
        "Nie ukończono pozycji: " +
        e.message +
        " Poprzednie wyniki zachowano; niepełna nowa wersja nie jest oznaczona jako gotowa.";
      orderMessage(text, true);
      msg(text);
      finishTaskProgress(e);
    } finally {
      orderPreparation.busy = false;
      renderOrderPreparation();
    }
  }, "Generowanie zamówienia");
}
