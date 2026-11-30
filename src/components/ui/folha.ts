/** No celular, diálogo vira folha presa ao rodapé, como em aplicativo: alcançável pelo polegar. */
export const FOLHA_NO_CELULAR = [
  "max-sm:left-0 max-sm:bottom-0 max-sm:top-auto max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0",
  "max-sm:max-h-[92dvh] max-sm:grid-cols-[minmax(0,1fr)] max-sm:overflow-y-auto",
  "max-sm:rounded-t-[21px] max-sm:border-x-0 max-sm:border-b-0",
  "max-sm:p-4 max-sm:pb-[calc(21px+env(safe-area-inset-bottom))]",
  "max-sm:data-[state=open]:zoom-in-100 max-sm:data-[state=closed]:zoom-out-100",
  "max-sm:data-[state=open]:slide-in-from-left-0 max-sm:data-[state=closed]:slide-out-to-left-0",
  "max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=closed]:slide-out-to-bottom",
].join(" ");
