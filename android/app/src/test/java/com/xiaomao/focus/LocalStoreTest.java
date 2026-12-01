package com.xiaomao.focus;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

public class LocalStoreTest {
    private static final class MemoryBackend implements LocalStore.Backend {
        final Map<String, JSONObject> documents = new LinkedHashMap<>();
        final Map<String, JSONObject> focusRecords = new LinkedHashMap<>();

        @Override
        public JSONObject readDoc(String key) throws JSONException {
            JSONObject value = documents.get(key);
            return value == null ? null : new JSONObject(value.toString());
        }

        @Override
        public void writeDoc(String key, JSONObject value) {
            if (value == null) {
                documents.remove(key);
                return;
            }
            try {
                documents.put(key, new JSONObject(value.toString()));
            } catch (JSONException error) {
                throw new RuntimeException(error);
            }
        }

        @Override
        public void clearDocuments() {
            documents.clear();
        }

        @Override
        public void upsertRecord(String id, JSONObject record) {
            try {
                focusRecords.put(id, new JSONObject(record.toString()));
            } catch (JSONException error) {
                throw new RuntimeException(error);
            }
        }

        @Override
        public void deleteRecord(String id) {
            focusRecords.remove(id);
        }

        @Override
        public void clearRecords() {
            focusRecords.clear();
        }

        @Override
        public List<Map.Entry<String, JSONObject>> allRecords() throws JSONException {
            List<Map.Entry<String, JSONObject>> rows = new ArrayList<>();
            for (Map.Entry<String, JSONObject> entry : focusRecords.entrySet()) {
                rows.add(new AbstractMap.SimpleEntry<>(entry.getKey(), new JSONObject(entry.getValue().toString())));
            }
            return rows;
        }

        @Override
        public Map<String, JSONObject> allDocuments() throws JSONException {
            Map<String, JSONObject> copy = new LinkedHashMap<>();
            for (Map.Entry<String, JSONObject> entry : documents.entrySet()) {
                copy.put(entry.getKey(), new JSONObject(entry.getValue().toString()));
            }
            return copy;
        }

        @Override
        public void runInTransaction(LocalStore.TransactionWork work) throws JSONException {
            work.run();
        }
    }

    @Test
    public void saveDataStripsRecordsFromDataDocumentAndLoadDataRestoresThem() throws Exception {
        MemoryBackend backend = new MemoryBackend();
        JSONArray records = new JSONArray();
        for (int i = 0; i < 200; i++) {
            records.put(new JSONObject()
                .put("id", "rec-" + i)
                .put("title", "高数刷题")
                .put("durationMs", 1_500_000L));
        }
        JSONObject input = new JSONObject()
            .put("schemaVersion", 1)
            .put("preferences", new JSONObject().put("defaultMinutes", 35).put("sound", true))
            .put("deletedRecordIds", new JSONArray().put("rec-1"))
            .put("records", records);

        LocalStore.saveData(backend, input, false);

        // Input object passed by caller must not be mutated
        assertTrue(input.has("records"));
        assertEquals(200, input.getJSONArray("records").length());

        // Stored main data document must NOT contain redundant records array
        JSONObject storedDoc = backend.readDoc("data");
        assertNotNull(storedDoc);
        assertFalse(storedDoc.has("records"));
        assertEquals(35, storedDoc.getJSONObject("preferences").getInt("defaultMinutes"));

        // Records table holds the non-deleted records (rec-1 deleted)
        assertEquals(199, backend.focusRecords.size());

        // loadData merges focus_records back into "records" and preserves preferences
        JSONObject loaded = LocalStore.loadData(backend);
        assertNotNull(loaded);
        assertEquals(35, loaded.getJSONObject("preferences").getInt("defaultMinutes"));
        assertEquals(199, loaded.getJSONArray("records").length());
    }

    @Test
    public void restoreSnapshotStripsLegacyEmbeddedRecordsFromDataDocument() throws Exception {
        MemoryBackend backend = new MemoryBackend();
        JSONArray records = new JSONArray()
            .put(new JSONObject().put("id", "r1").put("durationMs", 60_000L));
        JSONObject legacyDataDoc = new JSONObject()
            .put("schemaVersion", 1)
            .put("preferences", new JSONObject().put("defaultMinutes", 25))
            .put("records", records);
        JSONObject snapshot = new JSONObject()
            .put("documents", new JSONObject().put("data", legacyDataDoc))
            .put("records", records);

        LocalStore.restoreSnapshot(backend, snapshot);

        JSONObject storedDoc = backend.readDoc("data");
        assertNotNull(storedDoc);
        assertFalse(storedDoc.has("records"));
        assertEquals(1, backend.focusRecords.size());

        JSONObject loaded = LocalStore.loadData(backend);
        assertEquals(1, loaded.getJSONArray("records").length());
        assertEquals("r1", loaded.getJSONArray("records").getJSONObject(0).getString("id"));
    }
}
