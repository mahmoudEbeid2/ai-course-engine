// app/api/recommend/route.js
import { NextResponse } from "next/server";
import { db } from "../../lib/firebase";
import { collection, getDocs } from "firebase/firestore";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";

const embeddings = new GoogleGenerativeAIEmbeddings({
  apiKey: process.env.GOOGLE_GENAI_API_KEY,
  model: "text-embedding-004",
});

const cosineSimilarity = (a, b) => {
  const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
  const normA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
  const normB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
  return dot / (normA * normB);
};

const fetchCourses = async () => {
  const snapshot = await getDocs(collection(db, "courses"));
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
};

const generateCourseEmbeddings = async (courses) => {
  return Promise.all(
    courses.map(async (course) => {
      const result = await embeddings.embedDocuments([
        `${course.title || ""} ${course.description || ""}`,
      ]);

      // ❗ embedDocuments returns: number[][]
      const embedding = result[0];

      return { ...course, embedding };
    })
  );
};

export async function POST(req) {
  try {
    const { query } = await req.json();

    if (!query) {
      return NextResponse.json({ error: "No query provided" }, { status: 400 });
    }

    const courses = await fetchCourses();
    if (!courses.length) return NextResponse.json({ result: null });

    const coursesWithEmbeddings = await generateCourseEmbeddings(courses);

    // ❗ embedQuery returns: number[]
    const queryEmbedding = await embeddings.embedQuery(query);

    const ranked = coursesWithEmbeddings
      .map((course) => ({
        ...course,
        score: cosineSimilarity(course.embedding, queryEmbedding),
      }))
      .sort((a, b) => b.score - a.score);

    return NextResponse.json({ result: ranked[0] || null });
  } catch (err) {
    console.error("Server error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
