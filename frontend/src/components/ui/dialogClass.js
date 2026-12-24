// Shared by the dialog and the confirm dialog.
export const overlayClass = 'fixed inset-0 z-60 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0'
export const contentClass = 'fixed top-1/2 left-1/2 z-60 max-h-[calc(100dvh-48px)] w-[calc(100%-32px)] max-w-135 -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-popover p-6.5 text-base text-popover-foreground shadow-[0_18px_44px_rgb(21_21_21/.3)] duration-200 ease-settle data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-3.5'
export const titleClass = 'm-0 font-heading text-[22px] leading-tight font-semibold'
export const descriptionClass = 'mt-2 mb-0 leading-normal'
export const footerClass = 'mt-5 flex flex-wrap gap-2.5'
