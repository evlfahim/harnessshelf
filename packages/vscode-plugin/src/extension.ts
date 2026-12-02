import * as vscode from 'vscode';
import * as path from 'node:path';
import { openDatabase, ShelfStore } from '@harnessshelf/core';
import { listShelfItems, toggleEntryStatus, type ShelfItem } from './view-model';

class ShelfTreeProvider implements vscode.TreeDataProvider<ShelfItem> {
  private _onDidChange = new vscode.EventEmitter<ShelfItem | undefined | null>();
  readonly onDidChangeTreeData = this._onDidChange.event;

  constructor(private store: ShelfStore) {}

  refresh(): void { this._onDidChange.fire(undefined); }

  getTreeItem(item: ShelfItem): vscode.TreeItem {
    const ti = new vscode.TreeItem(item.label, vscode.TreeItemCollapsibleState.None);
    ti.description = item.description;
    ti.tooltip = item.reason ? `${item.label}\n${item.description}\n\nWhy: ${item.reason}` : `${item.label}\n${item.description}`;
    ti.contextValue = 'harnessshelf.entry';
    ti.command = { command: 'harnessshelf.toggleEntry', title: 'Toggle', arguments: [item] };
    return ti;
  }

  getChildren(): ShelfItem[] { return listShelfItems(this.store); }
}

function resolveDbPath(): string {
  const cfg = vscode.workspace.getConfiguration('harnessshelf');
  const configured = cfg.get<string>('dbPath');
  if (configured) return path.resolve(configured);
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  return path.join(folder ?? process.cwd(), 'harnessshelf.db');
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const db = openDatabase(resolveDbPath());
  const store = new ShelfStore(db);
  const provider = new ShelfTreeProvider(store);
  vscode.window.registerTreeDataProvider('harnessshelf.sidebar', provider);

  context.subscriptions.push(
    vscode.commands.registerCommand('harnessshelf.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('harnessshelf.toggleEntry', async (item?: ShelfItem) => {
      const entries = listShelfItems(store);
      let target = item;
      if (!target) {
        const picked = await vscode.window.showQuickPick(
          entries.map(e => ({ label: e.label, description: e.description, detail: e.reason, item: e })),
          { placeHolder: 'Select a shelf entry to toggle' },
        );
        if (!picked) return;
        target = picked.item;
      }
      const enabling = target.status !== 'enabled';
      let reason: string;
      if (enabling) {
        const input = await vscode.window.showInputBox({
          title: `Why enable ${target.label}?`,
          prompt: 'Record the reason for enabling this entry',
          ignoreFocusOut: true,
          validateInput: v => (v.trim() ? undefined : 'A reason is required to enable an entry'),
        });
        if (input === undefined) return; // cancelled
        reason = input.trim();
      } else {
        reason = 'disabled from VS Code';
      }
      try {
        toggleEntryStatus(store, target.id, reason);
        provider.refresh();
      } catch (err) {
        vscode.window.showErrorMessage(`HarnessShelf: ${(err as Error).message}`);
      }
    }),
    { dispose: () => db.close() },
  );
}

export function deactivate(): void {}
