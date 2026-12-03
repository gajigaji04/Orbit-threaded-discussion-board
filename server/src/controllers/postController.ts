import { Request, Response } from "express";
import * as Post from "../models/Post";

export async function createPost(req: Request, res: Response): Promise<void> {
  // 입력값은 라우트의 validateBody에서 검증됨
  const { title, content } = req.body;
  const newPost = await Post.create({ title, content });
  res.status(201).json(newPost);
}

export async function getPosts(_req: Request, res: Response): Promise<void> {
  const posts = await Post.findAll();
  res.json(posts);
}

export async function getPostById(req: Request, res: Response): Promise<void> {
  const post = await Post.findById(req.params.postId);
  if (!post) {
    res.status(404).json({ error: "Post not found" });
    return;
  }
  res.json(post);
}

export async function updatePost(req: Request, res: Response): Promise<void> {
  const { title, content } = req.body;
  const updatedPost = await Post.update(req.params.postId, { title, content });
  if (!updatedPost) {
    res.status(404).json({ error: "Post not found" });
    return;
  }
  res.json(updatedPost);
}

export async function deletePost(req: Request, res: Response): Promise<void> {
  const deleted = await Post.remove(req.params.postId);
  if (!deleted) {
    res.status(404).json({ error: "Post not found" });
    return;
  }
  res.json({ message: "Post deleted successfully" });
}
