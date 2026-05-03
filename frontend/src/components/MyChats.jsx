import React, { useEffect, useState } from 'react'
import { ChatState } from '../Context/ChatProvider';
import { Box, Button, Stack, Text, useToast } from '@chakra-ui/react';
import axios from 'axios'
import { AddIcon } from '@chakra-ui/icons';
import ChatLoading from './ChatLoading';
import { getSender } from '../config/ChatLogics';
import GroupChatModal from './misc/GroupChatModal';
import { decryptMessageContent, getLocalPlaintext, isEncryptedEnvelope } from '../utils/encryption';

const MyChats = ({fetchAgain}) => {
  const [loggedUser , setLoggedUser] = useState() ;
  const [messagePreviews, setMessagePreviews] = useState({}) ;
  const {user ,selectedChat ,setSelectedChat ,chats , setChats} = ChatState() ;

  const toast = useToast() ;

  const fetchChats = async () =>{
    try {
      const config = {
          headers : {
            Authorization : `Bearer ${user.token}`
          }
      }

      const {data} = await axios.get(`${import.meta.env.VITE_BACKEND_URL}/api/chat` , config) ;
      if(!chats.find((c) => c._id=== data._id)){
        setChats([data , ...chats])
      }
      setChats(data) ;
    }
    catch(error) {  
      toast({
        title : "Error Occurred!" ,
        description : "Failed to load the chats" ,
        status : "error" ,
        duration : 5000 ,
        isClosable : true ,
        position : 'bottom-left' 
      })
    }
  }

  const trimPreview = (content = '') => {
    return content.length > 50 ? content.substring(0, 51) + "..." : content;
  };

  const isEncryptedContent = (content = '') => {
    if (isEncryptedEnvelope(content)) return true;

    try {
      return Array.isArray(JSON.parse(content));
    } catch {
      return false;
    }
  };

  const getLatestMessagePreview = (message) => {
    if (messagePreviews[message._id]) return messagePreviews[message._id];
    return isEncryptedContent(message.content) ? 'Decrypting...' : trimPreview(message.content);
  };

  useEffect(()=>{
    setLoggedUser(JSON.parse(localStorage.getItem("userInfo"))) ;
    fetchChats() ;
  } , [fetchAgain])

  useEffect(() => {
    const decryptPreviews = async () => {
      if (!user || !Array.isArray(chats)) return;

      const previews = {};
      await Promise.all(chats.map(async (chat) => {
        if (!chat.latestMessage?._id) return;

        const cachedPlaintext = getLocalPlaintext(chat.latestMessage._id);
        const decryptedContent = cachedPlaintext ||
          await decryptMessageContent(chat.latestMessage, chat, user);

        previews[chat.latestMessage._id] = trimPreview(decryptedContent);
      }));

      setMessagePreviews(previews);
    };

    decryptPreviews();
  }, [chats, user])

  return (
    <Box
      display={{ base: selectedChat ? "none" : "flex", md: "flex" }}
      flexDir="column"
      alignItems="center"
      p={3}
      bg="white"
      w={{ base: "100%", md: "31%" }}
      borderRadius="lg"
      borderWidth="1px"
    >
      <Box
        pb={3}
        px={3}
        fontSize={{ base: "28px", md: "30px" }}
        fontFamily="Work sans"
        d="flex"
        w="100%"
        justifyContent="space-between"
        alignItems="center"
      >
        My Chats
        <GroupChatModal>
          <Button
            d="flex"
            fontSize={{ base: "17px", md: "10px", lg: "17px" }}
            rightIcon={<AddIcon />}
          >
            New Group Chat
          </Button>
        </GroupChatModal>
      </Box>
      <Box
        d="flex"
        flexDir="column"
        p={3}
        bg="#F8F8F8"
        w="100%"
        h="100%"
        borderRadius="lg"
        overflowY="hidden"
      >
        {chats ? (
          <Stack overflowY="scroll">
            {chats.map((chat) => (
              <Box
                onClick={() => setSelectedChat(chat)}
                cursor="pointer"
                bg={selectedChat === chat ? "#38B2AC" : "#E8E8E8"}
                color={selectedChat === chat ? "white" : "black"}
                px={3}
                py={2}
                borderRadius="lg"
                key={chat._id}
              >
                <Text>
                  {!chat.isGroupChat
                    ? getSender(loggedUser, chat.users)
                    : chat.chatName}
                </Text>
                {chat.latestMessage && (
                  <Text fontSize="xs">
                    {chat.latestMessage?.sender?.name && (
                      <b>{chat.latestMessage.sender.name} : </b>
                    )}
                    {getLatestMessagePreview(chat.latestMessage)}
                  </Text>
                )}
              </Box>
            ))}
          </Stack>
        ) : (
          <ChatLoading />
        )}
      </Box>
    </Box>
  );
}

export default MyChats
