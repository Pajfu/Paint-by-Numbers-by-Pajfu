// Only editors launched explicitly from an order receive this capability.
// The original application, folder handles and painting stay in their own realm.
let orderEditorBinding = null;
function configureOrderEditor(bridge) {
  if (!R || orderEditorBinding)
    throw Error("Nie można przypisać zamówienia do tego edytora.");
  orderProjectOrigins.set(R, copyOrderProjectOrigin(bridge.origin));
  orderEditorBinding = {
    bridge,
    result: R,
    orig,
    orig0,
    img,
    bgimg,
    frame: workflowFrameKey(),
    dimensions: JSON.stringify([R.W, R.H, R.px, R.size, R.land]),
  };
  $("order-editor").hidden = false;
  syncImageColors();
  $("order-editor-title").textContent = bridge.title;
  $("order-editor-message").textContent =
    "Wprowadź poprawki i zapisz nową wersję zamówienia. Poprzednie pliki pozostaną zachowane. Karta z listą zamówień musi pozostać otwarta.";
}
function checkOrderEditorFrame(binding) {
  if (!binding.bridge.alive())
    throw Error(
      "Zamknięto kartę zamówień. Zapisz projekt .pbn i otwórz zamówienie ponownie.",
    );
  if (
    R !== binding.result ||
    orig !== binding.orig ||
    orig0 !== binding.orig0 ||
    img !== binding.img ||
    bgimg !== binding.bgimg ||
    workflowFrameKey() !== binding.frame ||
    JSON.stringify([R?.W, R?.H, R?.px, R?.size, R?.land]) !== binding.dimensions
  )
    throw Error(
      "Zmieniono zdjęcie, projekt, płótno lub kadr. Otwórz edycję właściwego wyniku ponownie z listy zamówień.",
    );
}
async function regenerateOrderEditor() {
  const binding = orderEditorBinding;
  if (!binding || binding.busy || operationBusy) return;
  binding.busy = true;
  $("order-editor-publish").disabled = true;
  let ownerWatch;
  try {
    checkOrderEditorFrame(binding);
    const previous = R,
      origin = copyOrderProjectOrigin(orderProjectOrigins.get(previous)),
      policy = { minFontPt: previous.minFontPt, brushMm: previous.brushMm };
    await exclusive(async (token) => {
      let disconnected = false;
      ownerWatch = setInterval(() => {
        if (disconnected) return;
        try {
          if (binding.bridge.alive()) return;
        } catch (_) {}
        disconnected = true;
        cancelOperation();
      }, 200);
      await gen((built) => {
        checkOperation(token);
        checkOrderEditorFrame(binding);
        if (
          built.size !== previous.size ||
          built.land !== previous.land ||
          !orderResumePolicyMatches(built, policy)
        )
          throw Error(
            "Zachowaj płótno i orientację zamówienia oraz minimum numeru i pędzel wersji bazowej.",
          );
        orderProjectOrigins.set(built, origin);
        binding.result = built;
        binding.dimensions = JSON.stringify([
          built.W,
          built.H,
          built.px,
          built.size,
          built.land,
        ]);
        binding.regenerated = true;
        editedPaintings.add(built);
        paintingRevision++;
      });
      if (R !== previous) {
        $("order-editor-message").textContent =
          "Wygenerowano ponownie z bieżącymi wykluczeniami. Sprawdź obraz i kliknij Zapisz nową wersję zamówienia. Poprzedni wynik nie został zmieniony.";
        msg($("order-editor-message").textContent);
      } else if (disconnected) {
        msg(
          "Zamknięto kartę zamówień. Przerwano generowanie; dotychczasowy obraz zachowano.",
        );
      }
    }, "Ponowne generowanie zamówienia");
  } catch (error) {
    msg("Nie wygenerowano nowego podglądu: " + error.message);
  } finally {
    clearInterval(ownerWatch);
    binding.busy = false;
    $("order-editor-publish").disabled = false;
    syncImageColors();
    syncColorPanelActions();
  }
}
$("order-editor-publish").onclick = async () => {
  const binding = orderEditorBinding;
  if (!binding || binding.busy || operationBusy) return;
  binding.busy = true;
  $("order-editor-publish").disabled = true;
  const message = (text) => {
    $("order-editor-message").textContent = text;
  };
  const startedAt = performance.now();
  try {
    checkOrderEditorFrame(binding);
    const finalStart = performance.now();
    if (!(await finishEditorEdits()))
      throw Error(
        "Nie udało się zakończyć kontroli edycji. Poprawki nie zostały opublikowane.",
      );
    const finalizationMs = performance.now() - finalStart;
    checkOrderEditorFrame(binding);
    let failure;
    await exclusive(async (token) => {
      const check = () => {
        checkOperation(token);
        checkOrderEditorFrame(binding);
      };
      let ownerWatch;
      try {
        check();
        const disconnected = new Promise((_, reject) => {
          ownerWatch = setInterval(() => {
            try {
              if (binding.bridge.alive()) return;
            } catch (_) {}
            const error = Error(
              "Zamknięto kartę zamówień; sprawdź stan folderu po ponownym otwarciu.",
            );
            error.unconfirmed = true;
            reject(error);
          }, 200);
        });
        // Regular cancellation is settled by the writer. Once metadata close
        // commits a version, a late cancel cannot turn that success into failure.
        const result = await Promise.race([
          binding.bridge.publish(
            async (input, emit, parentCheck) => {
              const both = () => {
                parentCheck();
                check();
              };
              return await exportOrderResult(input, emit, {
                check: both,
                startedAt,
                edited: true,
                regenerated: !!binding.regenerated,
                finalizationMs,
              });
            },
            check,
            () => cancelOperation(),
          ),
          disconnected,
        ]);
        orderProjectOrigins.set(R, copyOrderProjectOrigin(result.orderOrigin));
        paintingSaved();
        binding.regenerated = false;
        message(
          result.status === "generated"
            ? "✓ Zapisano nową wersję zamówienia. Oczekuje ponownej oceny wyglądu. Folder: wyniki/" +
                result.version
            : "Zapisano poprawiony projekt jako „Do poprawy”. Kontrola nadal blokuje szablony do druku. Folder: wyniki/" +
                result.version,
        );
        msg($("order-editor-message").textContent);
      } catch (e) {
        failure = e;
        throw e;
      } finally {
        clearInterval(ownerWatch);
      }
    }, "Zapis poprawionej wersji zamówienia");
    if (failure) throw failure;
  } catch (e) {
    message(
      (e.unconfirmed
        ? "Nie udało się potwierdzić zapisu: "
        : "Nie zapisano nowej wersji: ") +
        e.message +
        " Wcześniejszy wynik zachowano; możesz zapisać projekt .pbn.",
    );
  } finally {
    binding.busy = false;
    $("order-editor-publish").disabled = false;
  }
};
function orderEditorBridge(order, row, viewed, target) {
  const publisher = createOrderEditPublisher(
      OrderFolders,
      OrderReview,
      writeOrderResult,
      order,
      row,
      viewed,
    ),
    owner = window;
  return {
    title: `Poprawki zamówienia ${order.name} / ${row.name}`,
    origin: publisher.origin(),
    alive: () => !owner.closed,
    async publish(produce, childCheck, cancelChild) {
      childCheck();
      if (target.closed || owner.closed)
        throw Error("Zamknięto kartę zamówienia lub edytora.");
      if (
        operationBusy ||
        (orderPreparation.busy &&
          (!orderReviewSession ||
            orderReviewSession.row !== row ||
            orderReviewSession.pending))
      )
        throw Error(
          "Lista zamówień wykonuje inne zadanie. Poczekaj i ponów zapis poprawek.",
        );
      if (orderReviewSession?.row === row) closeOrderReview();
      let result, failure;
      await exclusive(async (token) => {
        const check = () => {
          checkOperation(token);
          if (target.closed) throw Error("Zamknięto kartę edycji.");
          childCheck();
        };
        cancellationListeners.add(cancelChild);
        orderPreparation.busy = true;
        syncOrderPreparationView();
        try {
          orderMessage(`Zapisywanie poprawek: ${order.name} / ${row.name}…`);
          result = await publisher.publish(
            (input, emit) => produce(input, emit, check),
            check,
          );
          orderMessage(
            result.status === "generated"
              ? "Zapisano poprawioną wersję. Oczekuje oceny wyglądu."
              : "Poprawiony projekt zapisano jako „Do poprawy”; szablony pozostają zablokowane.",
          );
          msg($("orders-message").textContent);
        } catch (e) {
          failure = e;
          orderMessage("Nie opublikowano poprawek: " + e.message, true);
          throw e;
        } finally {
          cancellationListeners.delete(cancelChild);
          orderPreparation.busy = false;
          // Preserve other rows' unsaved settings and the operator's R/history.
          // If the table was re-read, its model is now stale and needs a refresh.
          if (orderPreparation.folder?.orders.includes(order)) {
            orderPreparation.rowViews.get(row)?.();
            orderPreparation.orderViews.get(order)?.();
          } else
            orderMessage(
              failure
                ? "Nie zapisano poprawek. Odczytaj folder ponownie."
                : "Zapis ukończony. Odczytaj folder ponownie, aby odświeżyć listę.",
              !!failure,
            );
          syncOrderPreparationView();
        }
      }, "Zapis poprawionej wersji zamówienia");
      if (failure) throw failure;
      if (!result) throw Error("Nie rozpoczęto zapisu. Ponów próbę.");
      return { ...result, orderOrigin: publisher.origin() };
    },
  };
}
