/**
 * An input wrapper, enabling things like syntax highlighting, selection, carets, completion and hints in HTML inputs.
 * 
 * Author: Lukas (thelstv)
 * Copyright: (c) https://lstv.space 2026
 * No commercial or training use permitted.
 * This code is not open-source.
 */

/**
  * Uses canvas.measureText to compute and return the width of the given text of given font in pixels.
  * 
  * @param {String} text The text to be rendered.
  * @param {String} font The css font descriptor that text is to be rendered with (e.g. "bold 14px verdana").
  * 
  * @see https://stackoverflow.com/questions/118241/calculate-text-width-with-javascript/21015393#21015393
  */
function getTextWidth(text, font) {
    getTextWidth.canvas ??= document.createElement("canvas");
    const context = getTextWidth.canvas.getContext("2d");
    context.font = font;
    const metrics = context.measureText(text);
    return metrics.width;
}

/**
 * Efficient singleton input completion menu
 */
class CompletionMenu {
    currentTextField = null;
    isVisible = false;

    constructor() {
        this.menuElement = document.createElement("div");
        this.menuElement.className = "completion-menu";
        this.menuElement.style.display = "none";

        document.addEventListener('pointerdown', (e) => {
            if (!this.isVisible) return;

            const textField = this.currentTextField;
            if(!textField) return;

            if (!(textField.focusElement || this.menuElement)?.contains(e.target)) return this.hide();

            const item = e.target.closest('.completion-item');
            if(!item) return;

            const index = parseInt(item.dataset.index);
            if(!isNaN(index)) {
                this.autoCompletionIndex = index;
                textField?.completionAcceptCallback?.();
            }
        }, { passive: true });
    }

    #autoCompletionIndex = 0;
    get autoCompletionIndex() {
        return this.#autoCompletionIndex;
    }

    set autoCompletionIndex(value) {
        const textField = this.currentTextField;
        if(!textField) return;

        const itemCount = textField?.completionCountCallback?.() || 0;

        value ||= 0;

        if(value < 0) {
            value = itemCount - 1;
        } else if(value >= itemCount) {
            value = 0;
        }

        const selectedItem = this.menuElement.querySelector('.completion-item.selected');
        if (selectedItem) {
            selectedItem.classList.remove('selected');
        }

        const completion = textField?.completionGetCallback?.(value);//.#currentCompletions[value];
        if(typeof completion === "object" && completion !== null) {
            if(this.iconElement) {
                this.iconElement.className = (completion && completion.icon) || this.options.defaultIcon;
            }

            // Show hint
            textField.setHint((completion?.name || completion?.value || "").toLowerCase(), textField.currentPart.toLowerCase());
        } else {
            textField.hideHint();
        }

        for (let i = 0; i < this.menuElement.children.length; i++) {
            const child = this.menuElement.children[i];

            // Stop if we reach hidden items
            if (child.style.display === "none") break;

            child.classList.toggle('selected', i === value);
        }

        this.#autoCompletionIndex = value;
        LS.CustomTextField.completionMenu.scrollToSelectedItem();
    }

    show() {
        const textField = this.currentTextField;
        if(!textField) return;

        textField.focusElement.appendChild(this.menuElement);
        this.menuElement.style.display = "flex";
        this.isVisible = true;
        this.updatePosition();
    }

    hide() {
        this.menuElement.style.display = "none";
        this.isVisible = false;
    }

    update(item, index) {
        const menuItem = this.menuElement.children[index] || LS.Create("div.completion-item>i+span+span.completion-description", { parent: this.menuElement });

        menuItem.children[0].className   = item.icon || this.options.defaultIcon;
        menuItem.children[1].textContent = item.name;
        menuItem.children[2].textContent = item.description? ` - ${item.description}` : '';

        menuItem.setAttribute("data-ls-accent", item.accentColor || '');
        menuItem.classList.toggle("has-accent", !!item.accentColor);

        menuItem.style.display = "flex";
        menuItem.dataset.index = index;
        return menuItem;
    }

    updatePosition() {
        const textField = this.currentTextField;
        if(!textField) return;

        const fontWidth = textField.fontWidth;
        if (!this.menuElement || !textField.input) return;

        const scrollLeft = textField.input.scrollLeft || 0;
        const anchor = Math.max(0, ((textField.input.selectionEnd || 0) * fontWidth) - scrollLeft);

        const inputRect = textField.input.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const menuWidth = Math.min(600, viewportWidth - 20); // Max ?px or viewport - padding

        let menuLeft = anchor;
        if (inputRect.left + anchor + menuWidth > viewportWidth) {
            // Menu would overflow right, adjust position
            menuLeft = Math.max(0, viewportWidth - inputRect.left - menuWidth - 10);
        }

        this.menuElement.style.transform = `translateX(${menuLeft}px)`;
        this.menuElement.style.maxWidth = `${menuWidth}px`;
    }

    scrollToSelectedItem() {
        if (!this.menuElement) return;

        const selectedItem = this.menuElement.querySelector('.completion-item.selected');
        if (selectedItem) {
            selectedItem.scrollIntoView({
                block: 'center',
                inline: 'nearest',
                behavior: 'smooth'
            });
        }
    }

    flush(required = 0) {
        let removed = 0;
        for(let i = this.menuElement.children.length - 1; i >= required; i--) {
            const child = this.menuElement.children[i];

            // Keep up to 5 hidden items as an extra buffer to avoid creating/removing elements.
            if(removed <= 5) {
                child.style.display = "none";
            } else {
                this.menuElement.removeChild(child);
            }
            removed++;
        }

        if(required === 0) {
            this.hide();
        } else {
            this.autoCompletionIndex = 0;
            this.show();
        }
    }
}

const completionMenu = new CompletionMenu();


/**
 * @typedef {Object} TextFieldOptions
 * @property {HTMLElement} [container] - The wrapper element (optional)
 * @property {HTMLInputElement} [input] - The input element (optional)
 * @property {boolean} [caret] - Whether to enable a custom caret
 * @property {boolean} [selectionHighlight] - Whether to enable custom selection highlight
 * @property {boolean} [hint] - Whether to enable a hint element
 * @property {boolean} [nativeMode] - A preset that if true, disables all of custom caret/selection/hint, and displays the native input instead for a "transparent" experience. Only customized content will apply. Use if you want to keep your existing input appearance and only change how the text renders.
 * @property {HTMLElement} [textDisplayElement] - The text display element (optional)
 * @property {HTMLElement} [hintElement] - The hint element (optional)
 * @property {HTMLElement} [caretElement] - The caret element (optional)
 * @property {string} [mode="custom"] - Mode (inline or custom). Inline mode = regular HTML input appearance; custom = clear appearance
 * I aint gonna bother with the rest since nobody cares anyway. Nobody appreciates human written docs smh
 */

class CustomTextField extends LS.Component {
    static { LS.register(this, { name: "CustomTextField", global: true }) }

    static completionMenu = completionMenu;

    /**
     * @type {TextFieldOptions}
     */
    options = {};

    abortController = new AbortController();

    constructor(input, options) {
        super();

        if(typeof options === "object") {
            if(input) options.input = input;
        } else {
            options = input || {};
        }

        this.input     = options.input     ?? document.createElement("input");
        this.font      = options.font      ?? "monospace";

        if(!(this.input instanceof HTMLInputElement)) {
            console.error(this.input);
            throw new Error("CustomTextField requires an HTMLInputElement");
        }

        this.textSize      = LS.Util.toCSSSize(options.textSize ?? "16px");
        this.fontWidth     = options.fontWidth     ?? getTextWidth("A", `${this.textSize} ${this.font}`);
        this.letterSpacing = options.letterSpacing ?? 0;
        this.minHeight     = options.minHeight     ?? 0;

        this.input.classList.add("ls-custom-input");

        this.container = options.container ?? document.createElement("div");
        this.container.classList.add("ls-custom-input-container");

        this.contentContainer = options.contentContainer ?? document.createElement("div");
        this.contentContainer.classList.add("ls-custom-input-content-container");
        this.container.appendChild(this.contentContainer);

        if(options.paddingLeft)  this.contentContainer.style.left  = LS.Util.toCSSSize(options.paddingLeft);
        if(options.paddingRight) this.contentContainer.style.right = LS.Util.toCSSSize(options.paddingRight);

        if(options.nativeMode) {
            options.selectionHighlight = false;
            options.caret = false;
            options.hint = false;
            options.mode = "inline";
            this.input.style.caretColor = "var(--color, currentColor)";
        }

        if(options.selectionHighlight !== false)
            this.selectionHighlight = options.selectionHighlightElement ||
                this.container?.querySelector('.ls-custom-input-selection') || LS.Create("span.ls-custom-input-selection").addTo(this.contentContainer);

        if(options.caret !== false)
            this.caretElement       = options.caretElement          ||
                this.container?.querySelector('.ls-custom-input-caret')     || LS.Create("span.ls-custom-input-caret").addTo(this.contentContainer);

        this.textDisplayElement = this.options.textDisplayElement ?? LS.Create("span.ls-custom-input-text").addTo(this.contentContainer);

        if(options.hint !== false)
            this.hintElement        = this.options.hintElement        ?? LS.Create("span.ls-custom-input-hint").addTo(this.contentContainer);
        if(typeof options.hint === "string") this.setHint(options.hint);

        if(this.input.parentNode) {
            this.input.parentNode.replaceChild(this.container, this.input);
        }

        this.focusElement = options.focusElement || this.container;

        this.focusElement.classList.add("ls-custom-input-focusing-element");

        this.container.style.setProperty("--ls-monospace-font", this.font);
        this.container.style.setProperty("--ls-text-size", this.textSize);
        this.container.style.setProperty("--ls-font-width",     LS.Util.toCSSSize(this.fontWidth));
        this.container.style.setProperty("--ls-letter-spacing", LS.Util.toCSSSize(this.letterSpacing));

        this.container.appendChild(this.input);

        this.input.style.position = "absolute";
        this.input.style.inset    = "0";

        this.mode = options.mode;

        if(this.mode === "inline") {
            this.input.style.color    = "transparent";
            this.contentContainer.style.borderColor = "transparent";
            this.contentContainer.style.borderStyle = "solid";
            this.contentContainer.style.borderWidth = "0px";
        } else {
            this.input.style.opacity  = "0";
            this.input.style.margin   = "0";
            this.input.style.border   = "none";
            this.input.style.padding  = "0";
            this.input.style.height   = "unset";
            this.input.style.zIndex   = "10";
        }

        this.changeHandler  = options.changeHandler  || null;
        this.keydownHandler = options.keydownHandler || null;

        // -- Completion getters
        this.completionCountCallback  = options.completionCountCallback  || null;
        this.completionGetCallback    = options.completionGetCallback    || null;
        this.completionAcceptCallback = options.completionAcceptCallback || null;

        // -- Setup event handlers
        const eventOpt = { signal: this.abortController.signal };

        if(options.watchInput !== false) {
            const self = this;
            const desc = this.input.tagName === "TEXTAREA"? LS.Input.TEXTAREA_VALUE_DESCRIPTOR: LS.Input.INPUT_VALUE_DESCRIPTOR;

            Object.defineProperty(this.input, 'value', {
                get() {
                    return desc.get.call(this);
                },

                set(value) {
                    desc.set.call(this, value);
                    self.onInput();
                }
            });

            this.input.addEventListener('input',   (e) => this.onInput(e), eventOpt);
            this.input.addEventListener('change',  (e) => this.onInput(e), eventOpt);
        }

        this.input.addEventListener('keydown', (e) => { this.keydownHandler && this.keydownHandler(e); requestAnimationFrame(() => this.updateCaretPosition()) }, eventOpt);
        this.input.addEventListener('keyup',   ()  => this.updateCaretPosition(), eventOpt);
        this.input.addEventListener('select',  ()  => this.updateCaretPosition(), eventOpt);
        this.input.addEventListener('mouseup', ()  => this.updateCaretPosition(), eventOpt);
        this.input.addEventListener('scroll',  ()  => this.updateCaretPosition(), eventOpt);

        this.input.addEventListener('focus',   ()  => { this.focusElement.classList.add('focused'); this.updateTransparentStyles();    },    eventOpt);
        this.input.addEventListener('blur',    ()  => { this.focusElement.classList.remove('focused'); this.updateTransparentStyles(); }, eventOpt);

        // Is this necessary?
        this.input.addEventListener('touchend', () => {
            this.requestAnimationFrame(() => this.updateCaretPosition());
        }, eventOpt);

        document.addEventListener('selectionchange', () => {
            if (document.activeElement === this.input) {
                this.updateCaretPosition();
            }
        }, eventOpt);

        // -- Initial value
        requestAnimationFrame(() => this.onInput());
    }

    updateTransparentStyles() {
        if(this.mode !== "inline") return;

        // Inherit some properties for transparent mode
        const style = getComputedStyle(this.input);
        this.contentContainer.style.borderRadius = style.borderRadius;

        const borderW = style.borderWidth;
        if(borderW) this.contentContainer.style.borderWidth = borderW;
        // this.contentContainer.style.padding = style.padding;

        this.contentContainer.style.left  ??= style.paddingLeft;
        this.contentContainer.style.right ??= style.paddingRight;
        this.contentContainer.style.margin       = style.margin;

        if(this.input.tagName === "INPUT") {
            this.contentContainer.style.display = "flex";
            this.contentContainer.style.alignItems = "center";
        }

        this.container.style.minHeight = LS.Util.toCSSSize(Math.max(this.minHeight, this.input.getBoundingClientRect().height));
    }

    updateCaretPosition() {
        if (!this.input) return;

        const fontWidth = this.fontWidth;
        const selectionStart = this.input.selectionStart ?? 0;
        const selectionEnd   = this.input.selectionEnd ?? 0;
        const hasSelection   = selectionEnd !== selectionStart;
        const scrollLeft     = this.input.scrollLeft || 0;
        this.contentContainer.scrollLeft = scrollLeft;

        this.updateTransparentStyles();

        if (this.caretElement) {
            this.caretElement.style.transform = `translateX(${Math.max(0, selectionEnd * fontWidth)}px)`;
        }

        if (this.selectionHighlight) {
            if (hasSelection) {
                const selectionLeft = Math.max(0, selectionStart * fontWidth);
                const selectionWidth = Math.max(0, (selectionEnd - selectionStart) * fontWidth);
                this.selectionHighlight.style.transform = `translateX(${selectionLeft}px)`;
                this.selectionHighlight.style.width = `${selectionWidth}px`;
            } else {
                this.selectionHighlight.style.width = '0';
            }
        }

        if (this.focusElement) {
            this.focusElement.classList.toggle('selection', hasSelection);
        }
    }

    setValue(value) {
        this.input.value = value;
        this.onInput(null, value);
    }

    getValue() {
        return this.input.value || "";
    }

    set value(value) {
        return this.setValue(value);
    }

    get value() {
        return this.getValue();
    }

    focus() {
        this.input.focus();
        this.updateCaretPosition();
    }

    blur() {
        this.input.blur();
    }

    onInput(e = null, value = null) {
        value ??= this.getValue();

        if(typeof this.changeHandler === "function") {
            value = this.changeHandler(e, value) ?? value;
        }

        if (this.textDisplayElement) {
            this.textDisplayElement.replaceChildren();

            if(typeof value === "string")
                this.textDisplayElement.textContent = value;
            else if(Array.isArray(value))
                this.textDisplayElement.replaceChildren(...value);
            else if(value instanceof Node)
                this.textDisplayElement.replaceChildren(value);
        }

        this.updateCaretPosition();
    }

    setHint(text, slicePart = null) {
        if(!this.hintElement) return;
        if(!text) return this.hideHint();

        if(!slicePart) {
            this.hintElement.textContent = text;
        } else {
            if(text.startsWith(slicePart)) {
                this.hintElement.textContent = text.slice(slicePart.length);
            } else {
                this.hideHint();
            }
        }

        this.hintElement.style.display = "inline";
    }

    hideHint() {
        this.hintElement && (this.hintElement.style.display = "none");
    }

    destroy() {
        this.abortController.abort();
        this.abortController = null;

        this.input = null;
        this.textDisplayElement = null;

        this.hintElement  = null;
        this.caretElement = null;
        this.selectionHighlight = null;

        this.changeHandler = null;

        if(completionMenu.currentTextField === this) {
            completionMenu.hide();
            completionMenu.currentTextField = null;
        }

        this.contentContainer = null;
        this.container.remove();
        this.container = null;
        super.destroy();
    }
}

/*@ls-export*/ if (typeof module !== "undefined" && module.exports) {
    module.exports = CustomTextField;
}

export default CustomTextField;