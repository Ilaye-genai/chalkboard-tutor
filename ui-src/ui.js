// The two protocol libraries, bundled once into web/ui.bundle.js (see package.json).
import {HttpAgent} from '@ag-ui/client';
import {MessageProcessor} from '@a2ui/web_core';
import {basicCatalog, setMarkdownRenderer, injectBasicCatalogStyles} from '@a2ui/web_core/catalogs/basic/v1';
import {A2uiSurface} from '@a2ui/lit';
import {renderMarkdown} from '@a2ui/markdown-it';

setMarkdownRenderer(renderMarkdown);
injectBasicCatalogStyles();
customElements.get('a2ui-surface') || customElements.define('a2ui-surface', A2uiSurface);

/** Draws one A2UI surface inside `box`. `onAction` gets what the student pressed. */
function surface(box, messages, onAction) {
  const processor = new MessageProcessor([basicCatalog], onAction);
  processor.onSurfaceCreated(model => {
    const element = document.createElement('a2ui-surface');
    element.surface = model;
    box.append(element);
  });
  processor.processMessages(messages);
}

window.Tutor = {HttpAgent, surface, catalogId: basicCatalog.id};
