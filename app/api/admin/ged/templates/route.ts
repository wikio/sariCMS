import { NextRequest, NextResponse } from 'next/server';
import { gedStore } from '@/lib/ged/store.mjs';
import { failure } from '@/lib/ged/http';

/**
 * /api/admin/ged/templates — le catalogue des gabarits de l'atelier.
 *
 * Les gabarits vivent dans `public/canvas/templates/` : un JSON Fabric par gabarit,
 * plus `index.json` pour les fiches. Ce choix, et non une table, tient à ce qu'un
 * gabarit est du code et non une donnée : il accompagne la charte livrée avec le
 * projet, se relit dans un diff, se déploie sans migration, et Next le sert déjà en
 * statique — un client peut donc charger `story-ete.json` directement, sans API.
 *
 * L'écriture reste nécessaire (`POST`, `DELETE`) pour qu'un atelier puisse publier le
 * canvas courant comme gabarit réutilisable : il écrit le fichier sous `public/canvas`
 * et recale l'index, au lieu de déposer un énième asset dans la GED.
 */

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');
  try {
    if (id) {
      const { meta, template } = await gedStore.readTemplate(String(id));
      return NextResponse.json({ meta, template });
    }
    return NextResponse.json(await gedStore.listTemplates());
  } catch (error) {
    return failure(error, 'Catalogue des gabarits indisponible');
  }
}

export async function POST(request: NextRequest) {
  const maxBodyBytes = 6 * 1024 * 1024;
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > maxBodyBytes) {
    return NextResponse.json({ error: 'Le corps du gabarit dépasse la limite de 6 Mo.' }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    const reader = request.body?.getReader();
    if (!reader) throw new Error('empty body');
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBodyBytes) {
        await reader.cancel();
        return NextResponse.json({ error: 'Le corps du gabarit dépasse la limite de 6 Mo.' }, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('object expected');
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Corps attendu : un objet JSON valide de moins de 6 Mo.' }, { status: 400 });
  }
  if (!body.id || !body.template) {
    return NextResponse.json({ error: 'Paramètres attendus : id, template.' }, { status: 400 });
  }
  try {
    const meta = await gedStore.saveTemplate({ id: String(body.id), meta: body.meta as never, template: body.template });
    return NextResponse.json({ meta }, { status: 201 });
  } catch (error) {
    return failure(error, 'Publication du gabarit impossible');
  }
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Paramètre manquant : id.' }, { status: 400 });
  try {
    return NextResponse.json(await gedStore.deleteTemplate(String(id)));
  } catch (error) {
    return failure(error, 'Suppression du gabarit impossible');
  }
}
