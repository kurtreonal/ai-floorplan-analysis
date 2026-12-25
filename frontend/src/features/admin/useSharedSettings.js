import { applicationDefaults } from '../../api/applicationDefaults.js'
import { adminMaterialCatalog } from '../../api/materialPrices.js'
import { useLoaded } from '../../lib/useLoaded.js'

const load = async signal => { const [record, materials] = await Promise.all([applicationDefaults(null, signal), adminMaterialCatalog({ signal }).catch(() => null)]); return { ...record, materials } }

/** The settings everyone shares. `save` sends only the fields it gets; the others stay as they are. */
export function useSharedSettings() {
  const { data, state, retry, reload } = useLoaded(load)
  async function save(fields) {
    try { await applicationDefaults({ expected_revision: data.revision, ...fields }) } catch (failure) {
      if (failure.status !== 409) throw failure
      await reload()
      throw new Error('Someone else changed the settings. Your entries are still here. Check them, then save again.', { cause: failure })
    }
    await reload()
  }
  return { data, state, retry, save }
}
