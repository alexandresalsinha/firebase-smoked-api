const functions = require("firebase-functions");
const admin = require("firebase-admin");
const express = require("express");
const cors = require("cors");

admin.initializeApp();
const db = admin.firestore();

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

const COLLECTION_NAME = "smoke_logs";

// Create a new entry
app.post("/smoke", async (req, res) => {
    try {
        const { type, note } = req.body;

        // Basic validation
        if (!type) {
            return res.status(400).send({ error: "Missing required field: type" });
        }

        const newEntry = {
            type, // 'cigarette' or 'joint'
            note: note || "",
            timestamp: admin.firestore.FieldValue.serverTimestamp(),
            createdAt: new Date().toISOString()
        };

        const docRef = await db.collection(COLLECTION_NAME).add(newEntry);

        res.status(201).send({ id: docRef.id, ...newEntry });
    } catch (error) {
        console.error("Error adding document: ", error);
        res.status(500).send({ error: "Internal Server Error" });
    }
});

// Get all entries
app.get("/smoke", async (req, res) => {
    try {
        const snapshot = await db.collection(COLLECTION_NAME).orderBy("timestamp", "desc").get();
        const results = [];
        snapshot.forEach(doc => {
            // Convert serverTimestamp to date if needed, or send as is
            const data = doc.data();
            results.push({ id: doc.id, ...data });
        });
        res.status(200).send(results);
    } catch (error) {
        console.error("Error getting documents: ", error);
        res.status(500).send({ error: "Internal Server Error" });
    }
});

// Delete an entry
app.delete("/smoke/:id", async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) {
            return res.status(400).send({ error: "Missing document ID" });
        }

        await db.collection(COLLECTION_NAME).doc(id).delete();
        res.status(200).send({ message: `Document ${id} successfully deleted` });
    } catch (error) {
        console.error("Error deleting document: ", error);
        res.status(500).send({ error: "Internal Server Error" });
    }
});

// Get entries for the current "day" (9am to 9am)
app.get("/smoke/today", async (req, res) => {
    try {
        const now = new Date();
        const startTime = new Date(now);

        // If it's before 9am, the "day" started yesterday at 9am
        if (now.getHours() < 9) {
            startTime.setDate(startTime.getDate() - 1);
        }

        startTime.setHours(9, 0, 0, 0);

        const endTime = new Date(startTime);
        endTime.setDate(endTime.getDate() + 1); // 9am next day (or today if it was early morning)

        // Note: Using a composite index on [timestamp] is required for range queries + ordering
        const snapshot = await db.collection(COLLECTION_NAME)
            .where("timestamp", ">=", startTime)
            .where("timestamp", "<", endTime)
            .orderBy("timestamp", "desc")
            .get();

        const results = [];
        snapshot.forEach(doc => {
            const data = doc.data();
            results.push({ id: doc.id, ...data });
        });

        res.status(200).send({
            period: {
                start: startTime.toISOString(),
                end: endTime.toISOString()
            },
            count: results.length,
            data: results
        });
    } catch (error) {
        console.error("Error getting today's documents: ", error);
        res.status(500).send({ error: "Internal Server Error" });
    }
});

// Expose Express API as a single Cloud Function:
exports.api = functions.https.onRequest(app);
