package com.xiaomao.focus;

import android.content.Context;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.util.AbstractMap;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

final class LocalStore extends SQLiteOpenHelper implements FocusEngine.Store, LockEngine.Store {
    interface TransactionWork {
        void run() throws JSONException;
    }

    interface Backend {
        JSONObject readDoc(String key) throws JSONException;
        void writeDoc(String key, JSONObject value);
        void clearDocuments();
        void upsertRecord(String id, JSONObject record);
        void deleteRecord(String id);
        void clearRecords();
        List<Map.Entry<String, JSONObject>> allRecords() throws JSONException;
        Map<String, JSONObject> allDocuments() throws JSONException;
        void runInTransaction(TransactionWork work) throws JSONException;
    }

    private final Backend sqliteBackend = new Backend() {
        @Override public JSONObject readDoc(String key) throws JSONException { return LocalStore.this.read(key); }
        @Override public void writeDoc(String key, JSONObject value) { LocalStore.this.write(key, value); }
        @Override public void clearDocuments() {
            getWritableDatabase().delete("documents", null, null);
            FocusAccessibilityService.setActiveSession(false);
        }
        @Override public void upsertRecord(String id, JSONObject record) {
            ContentValues row = new ContentValues();
            row.put("id", id);
            row.put("value", record.toString());
            getWritableDatabase().insertWithOnConflict("focus_records", null, row, SQLiteDatabase.CONFLICT_REPLACE);
        }
        @Override public void deleteRecord(String id) { getWritableDatabase().delete("focus_records", "id=?", new String[]{id}); }
        @Override public void clearRecords() { getWritableDatabase().delete("focus_records", null, null); }
        @Override public List<Map.Entry<String, JSONObject>> allRecords() throws JSONException {
            List<Map.Entry<String, JSONObject>> rows = new ArrayList<>();
            try (Cursor cursor = getReadableDatabase().rawQuery("SELECT id,value FROM focus_records", null)) {
                while (cursor.moveToNext()) {
                    rows.add(new AbstractMap.SimpleEntry<>(cursor.getString(0), new JSONObject(cursor.getString(1))));
                }
            }
            return rows;
        }
        @Override public Map<String, JSONObject> allDocuments() throws JSONException {
            Map<String, JSONObject> docs = new LinkedHashMap<>();
            try (Cursor cursor = getReadableDatabase().rawQuery("SELECT key,value FROM documents", null)) {
                while (cursor.moveToNext()) {
                    docs.put(cursor.getString(0), new JSONObject(cursor.getString(1)));
                }
            }
            return docs;
        }
        @Override public void runInTransaction(TransactionWork work) throws JSONException {
            SQLiteDatabase db = getWritableDatabase();
            db.beginTransaction();
            try {
                work.run();
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
        }
    };

    private static LocalStore instance;
    static synchronized LocalStore get(Context context) { if(instance == null) instance = new LocalStore(context.getApplicationContext()); return instance; }
    private LocalStore(Context context) { this(context, "xiaomao-focus.db"); }
    LocalStore(Context context, String databaseName) { super(context, databaseName, null, 1); }
    @Override public void onCreate(SQLiteDatabase db) { db.execSQL("CREATE TABLE documents (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)"); db.execSQL("CREATE TABLE focus_records (id TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)"); }
    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) { }
    @Override public synchronized JSONObject read(String key) throws JSONException { try(Cursor cursor=getReadableDatabase().rawQuery("SELECT value FROM documents WHERE key=?",new String[]{key})) { return cursor.moveToFirst()?new JSONObject(cursor.getString(0)):null; } }
    @Override public synchronized void write(String key, JSONObject value) {
        if ("active".equals(key)) {
            FocusAccessibilityService.setActiveSession(value != null);
        }
        if (value == null) {
            getWritableDatabase().delete("documents", "key=?", new String[]{key});
            return;
        }
        ContentValues row = new ContentValues();
        row.put("key", key);
        row.put("value", value.toString());
        getWritableDatabase().insertWithOnConflict("documents", null, row, SQLiteDatabase.CONFLICT_REPLACE);
    }

    static JSONObject copyWithoutRecords(JSONObject data) throws JSONException {
        if (data == null) return null;
        JSONObject copy = new JSONObject();
        Iterator<String> keys = data.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (!"records".equals(key)) {
                copy.put(key, data.get(key));
            }
        }
        return copy;
    }

    static JSONObject loadData(Backend backend) throws JSONException {
        JSONObject data = backend.readDoc("data");
        if (data == null) return null;
        JSONArray records = new JSONArray();
        JSONArray deleted = data.optJSONArray("deletedRecordIds");
        for (Map.Entry<String, JSONObject> entry : backend.allRecords()) {
            boolean removed = false;
            if (deleted != null) {
                for (int i = 0; i < deleted.length(); i++) {
                    if (entry.getKey().equals(deleted.optString(i))) {
                        removed = true;
                        break;
                    }
                }
            }
            if (!removed) records.put(entry.getValue());
        }
        data.put("records", records);
        return data;
    }

    synchronized JSONObject loadData() throws JSONException {
        return loadData(sqliteBackend);
    }

    private void upsertRecord(JSONObject record) { sqliteBackend.upsertRecord(record.optString("id"), record); }

    static void saveData(Backend backend, JSONObject data, boolean replace) throws JSONException {
        backend.runInTransaction(() -> {
            if (replace) {
                backend.clearRecords();
                backend.writeDoc("active", null);
                backend.writeDoc("lastFinished", null);
                backend.writeDoc("rest", null);
            }
            JSONArray records = data.optJSONArray("records");
            if (records != null) {
                for (int i = 0; i < records.length(); i++) {
                    JSONObject record = records.getJSONObject(i);
                    backend.upsertRecord(record.optString("id"), record);
                }
            }
            JSONArray deleted = data.optJSONArray("deletedRecordIds");
            if (deleted != null) {
                for (int i = 0; i < deleted.length(); i++) {
                    backend.deleteRecord(deleted.getString(i));
                }
            }
            backend.writeDoc("data", copyWithoutRecords(data));
        });
    }

    synchronized void saveData(JSONObject data, boolean replace) throws JSONException {
        saveData(sqliteBackend, data, replace);
    }

    synchronized void finish(JSONObject record) { finish(record, null); }
    @Override public synchronized void finishLock(JSONObject record) throws JSONException {
        SQLiteDatabase db = getWritableDatabase(); db.beginTransaction();
        try {
            JSONObject history = read("lockHistory"); JSONArray previous = history == null ? new JSONArray() : history.getJSONArray("records");
            JSONArray records = new JSONArray().put(record);
            for (int i = 0; i < previous.length(); i++) records.put(previous.getJSONObject(i));
            write("lockHistory", new JSONObject().put("records", records)); write("active", null);
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }
    @Override public synchronized void finish(JSONObject record, JSONObject rest) {SQLiteDatabase db=getWritableDatabase();db.beginTransaction();try{if(record!=null&&record.optLong("durationMs")>0){upsertRecord(record);write("lastFinished",record);}write("active",null);write("rest",rest);db.setTransactionSuccessful();}finally{db.endTransaction();}}

    static JSONObject snapshot(Backend backend) throws JSONException {
        JSONObject[] result = new JSONObject[1];
        backend.runInTransaction(() -> {
            JSONObject documents = new JSONObject();
            JSONArray records = new JSONArray();
            for (Map.Entry<String, JSONObject> entry : backend.allDocuments().entrySet()) {
                documents.put(entry.getKey(), entry.getValue());
            }
            for (Map.Entry<String, JSONObject> entry : backend.allRecords()) {
                records.put(entry.getValue());
            }
            result[0] = new JSONObject().put("documents", documents).put("records", records);
        });
        return result[0];
    }

    synchronized JSONObject snapshot() throws JSONException {
        return snapshot(sqliteBackend);
    }

    static void restoreSnapshot(Backend backend, JSONObject snapshot) throws JSONException {
        JSONObject documents = snapshot.getJSONObject("documents");
        JSONArray records = snapshot.getJSONArray("records");
        JSONObject data = documents.optJSONObject("data");
        if (data == null || data.optInt("schemaVersion") != 1)
            throw new IllegalArgumentException("此恢复副本与当前版本不兼容");
        // Parse every row before entering the transaction; malformed backups never replace data.
        for (int i = 0; i < records.length(); i++) {
            if (records.getJSONObject(i).optString("id").isEmpty())
                throw new IllegalArgumentException("恢复副本记录损坏");
        }
        Iterator<String> keys = documents.keys();
        while (keys.hasNext()) documents.getJSONObject(keys.next());
        backend.runInTransaction(() -> {
            backend.clearDocuments();
            backend.clearRecords();
            Iterator<String> docKeys = documents.keys();
            while (docKeys.hasNext()) {
                String key = docKeys.next();
                if ("data".equals(key)) backend.writeDoc(key, copyWithoutRecords(documents.getJSONObject(key)));
                else if ("lockHistory".equals(key)) backend.writeDoc(key, documents.getJSONObject(key));
            }
            for (int i = 0; i < records.length(); i++) {
                JSONObject record = records.getJSONObject(i);
                backend.upsertRecord(record.optString("id"), record);
            }
        });
    }

    synchronized void restoreSnapshot(JSONObject snapshot) throws JSONException {
        restoreSnapshot(sqliteBackend, snapshot);
    }
}
